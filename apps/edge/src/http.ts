import { type ReceiptOutcome, type SignedReceipt } from 'temir-receipt';
import type { Context } from 'hono';

import type { Env } from './env';
import { keyFromHeaders, parseKey } from './ids';
import { computeCost } from './pricing';
import { StreamDigest, type forward } from './proxy';
import type { AuthorizeResult, Grant, ResolvedRoute, SettleResult } from './types';
import { StreamUsageParser } from './usage';
import type { AdminOp } from './workspace';

// Request helpers shared by the proxy, the model API and the billing routes.

export type C = Context<{ Bindings: Env }>;
export const MAX_BODY = 32 * 1024 * 1024;
export const PUBLIC_CORS = {
  'access-control-allow-origin': '*',
  'cache-control': 'public, max-age=60',
};

export const issuerOf = (c: C) =>
  (c.env.PUBLIC_URL || new URL(c.req.url).origin).replace(/\/+$/, '');
export const workspace = (env: Env, id: string) => env.WORKSPACE.get(env.WORKSPACE.idFromName(id));
export const receiptUrl = (issuer: string, ws: string, id: string) => `${issuer}/r/${ws}/${id}`;

export function errorJson(
  status: number,
  type: string,
  message: string,
  extra: Record<string, unknown> = {},
  headers: HeadersInit = {},
) {
  return new Response(JSON.stringify({ error: { type, message, ...extra } }), {
    status,
    headers: { 'content-type': 'application/json', ...headers },
  });
}

// ─────────────────────────── headers ──────────────────────────────

export function adminKey(c: C) {
  const parsed = parseKey(keyFromHeaders(c.req.raw.headers));
  return parsed?.kind === 'admin' ? parsed : null;
}

export async function admin(c: C, op: AdminOp, input: Record<string, unknown> = {}) {
  const key = adminKey(c);
  if (!key) return c.json({ error: 'missing or malformed admin key (tma_…)' }, 401);
  const result = await workspace(c.env, key.workspace).admin(key.secret, op, input, issuerOf(c));
  return new Response(result.json, {
    status: result.status,
    headers: { 'content-type': 'application/json' },
  });
}

/** Query objects have a null prototype, which the RPC boundary cannot serialize. */
export const query = (c: C) => ({ ...c.req.query() }) as Record<string, unknown>;
export const body = async (c: C) =>
  (await c.req.json().catch(() => ({}))) as Record<string, unknown>;

export function agentKey(c: C) {
  const parsed = parseKey(keyFromHeaders(c.req.raw.headers));
  return parsed?.kind === 'agent' ? parsed : null;
}

export function temirHeaders(
  issuer: string,
  ws: string,
  id: string,
  settled?: SettleResult,
): Record<string, string> {
  const headers: Record<string, string> = {
    'temir-receipt-id': id,
    'temir-receipt-url': receiptUrl(issuer, ws, id),
  };
  if (settled) {
    headers['temir-cost-usd'] = (settled.usd_micros / 1e6).toFixed(6);
    if (settled.day_remaining_usd_micros !== null) {
      headers['temir-budget-remaining-usd'] = (settled.day_remaining_usd_micros / 1e6).toFixed(6);
    }
  }
  return headers;
}

/**
 * Tool calls and plain HTTP calls have a flat price, so a streamed answer can carry its cost
 * up front. Model calls are priced from token usage, which only arrives at the end.
 */
export function upfrontCost(grant: Grant, served: ResolvedRoute | null): Record<string, string> {
  if (grant.kind === 'llm' || !served) return {};
  const cost = computeCost({
    kind: grant.kind,
    tool: grant.tool,
    perCallMicros: served.config.per_call_usd_micros,
    toolPrices: served.config.tool_prices,
  });
  return { 'temir-cost-usd': (cost.usd_micros / 1e6).toFixed(6) };
}

export function denied(
  issuer: string,
  ws: string,
  result: Extract<AuthorizeResult, { allow: false }>,
) {
  const status =
    result.reason === 'budget_exceeded' ||
    result.reason === 'call_cap_exceeded' ||
    result.reason === 'insufficient_credit'
      ? 402
      : result.reason === 'unknown_route'
        ? 404
        : 403;
  const id = result.receipt.payload.id;
  return errorJson(
    status,
    `temir_${result.reason}`,
    `Temir blocked this call: ${result.message}.`,
    { receipt_id: id, receipt_url: receiptUrl(issuer, ws, id) },
    temirHeaders(issuer, ws, id),
  );
}

export function outcomeOf(
  result: Awaited<ReturnType<typeof forward>>,
  ok: boolean,
  streamed = false,
): ReceiptOutcome {
  const last = result.attempts.at(-1);
  return {
    status: result.response?.status ?? 502,
    ok,
    latency_ms: Date.now() - result.startedAt,
    attempts: result.attempts,
    failover: result.attempts.length > 1 && !!result.response && (last?.status ?? 0) < 400,
    ...(streamed ? { streamed: true } : {}),
  };
}

export async function readBody(c: C): Promise<ArrayBuffer | null> {
  if (c.req.method === 'GET' || c.req.method === 'HEAD') return null;
  const length = Number(c.req.header('content-length') ?? 0);
  if (length > MAX_BODY) throw new Error('request body too large');
  const buffer = await c.req.arrayBuffer();
  if (buffer.byteLength > MAX_BODY) throw new Error('request body too large');
  return buffer;
}

export function parseJson(
  buffer: ArrayBuffer | null,
  contentType: string | undefined,
): Record<string, unknown> | null {
  if (!buffer || !buffer.byteLength || !(contentType ?? '').includes('json')) return null;
  try {
    const value = JSON.parse(new TextDecoder().decode(buffer)) as unknown;
    return value && typeof value === 'object' && !Array.isArray(value)
      ? (value as Record<string, unknown>)
      : null;
  } catch {
    return null;
  }
}

/**
 * Settle a streamed response at its end: hash the bytes, read usage from the events,
 * then write the receipt. The client gets the stream immediately. When the client hangs up
 * or the upstream breaks, the call is still settled (with `complete` false), kept alive by
 * `waitUntil`: a call that was streamed is never left unbilled.
 */
export function meterStream(
  upstream: Response,
  onDone: (
    digest: string,
    parser: StreamUsageParser,
    text: string,
    complete: boolean,
  ) => Promise<unknown>,
  keepText = false,
  waitUntil?: (promise: Promise<unknown>) => void,
): ReadableStream<Uint8Array> {
  const digest = new StreamDigest();
  const parser = new StreamUsageParser();
  const decoder = new TextDecoder();
  const reader = upstream.body!.getReader();
  let text = '';
  let cancelled = false;
  let settled: Promise<unknown> | null = null;
  const settle = (complete: boolean) => {
    settled ??= (async () => {
      parser.finish();
      await onDone(await digest.hex(), parser, text, complete);
    })().catch((error: unknown) => console.error('settling a stream failed', error));
    waitUntil?.(settled);
    return settled;
  };
  return new ReadableStream<Uint8Array>({
    async pull(controller) {
      let next: ReadableStreamReadResult<Uint8Array>;
      try {
        next = await reader.read();
      } catch (error) {
        controller.error(error);
        await settle(false);
        return;
      }
      if (next.done) {
        await settle(!cancelled);
        controller.close();
        return;
      }
      const chunk = next.value;
      parser.push(chunk);
      if (keepText && text.length < 1_000_000) text += decoder.decode(chunk, { stream: true });
      await digest.update(chunk);
      controller.enqueue(chunk);
    },
    async cancel(reason) {
      cancelled = true;
      await reader.cancel(reason).catch(() => undefined);
      await settle(false);
    },
  });
}
