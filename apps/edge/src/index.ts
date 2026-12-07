import { sha256, type ReceiptOutcome, type SignedReceipt } from 'temir-receipt';
import { Hono, type Context } from 'hono';

import type { Env } from './env';
import { keyFromHeaders, newWorkspaceId, parseKey } from './ids';
import {
  blockedToolResult,
  filterToolsList,
  parseMcpRequest,
  toolCallOf,
  toolCallSucceeded,
} from './mcp';
import { toolAllowed } from './policy';
import { downstreamHeaders, forward, isStream, StreamDigest, type OutboundRequest } from './proxy';
import { computeCost, PRICES_CHECKED_AT } from './pricing';
import { usingDevMasterKey } from './secrets';
import { getSigner, usingDevSigningKey } from './signing';
import type { AuthorizeResult, Grant, ResolvedRoute, SettleResult } from './types';
import { StreamUsageParser, usageFromJson } from './usage';
import type { AdminOp } from './workspace';

export { Workspace } from './workspace';

type C = Context<{ Bindings: Env }>;

const app = new Hono<{ Bindings: Env }>();
const MAX_BODY = 32 * 1024 * 1024;
const PUBLIC_CORS = { 'access-control-allow-origin': '*', 'cache-control': 'public, max-age=60' };

const issuerOf = (c: C) => (c.env.PUBLIC_URL || new URL(c.req.url).origin).replace(/\/+$/, '');
const workspace = (env: Env, id: string) => env.WORKSPACE.get(env.WORKSPACE.idFromName(id));
const receiptUrl = (issuer: string, ws: string, id: string) => `${issuer}/r/${ws}/${id}`;

function errorJson(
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

app.use('/api/*', async (c, next) => {
  await next();
  try {
    c.res.headers.set('x-content-type-options', 'nosniff');
    c.res.headers.set('referrer-policy', 'strict-origin-when-cross-origin');
    // Admin answers carry keys, spend and receipts: never cache them anywhere.
    if (c.req.path.startsWith('/api/v1/')) c.res.headers.set('cache-control', 'no-store');
  } catch {
    // A response handed back from a Durable Object (the live socket) keeps its own headers.
  }
});

// ────────────────────────── rate limits ───────────────────────────

/**
 * Cheap guards in front of the Durable Objects. Counts are kept per Cloudflare location and
 * cost nothing to check, so a flood is turned away before it reaches storage.
 */
app.use('*', async (c, next) => {
  const url = new URL(c.req.url);
  if (c.req.method === 'POST' && url.pathname === '/api/workspaces') {
    const ip = c.req.header('cf-connecting-ip') ?? 'local';
    const outcome = await c.env.SIGNUP_LIMIT?.limit({ key: `signup:${ip}` });
    if (outcome && !outcome.success)
      return errorJson(
        429,
        'rate_limited',
        'Too many new workspaces from this address.',
        {},
        { 'retry-after': '60' },
      );
    return next();
  }
  const ws =
    /^\/api\/r\/(w[0-9A-Za-z]{11})\//.exec(url.pathname)?.[1] ??
    parseKey(keyFromHeaders(c.req.raw.headers, url))?.workspace;
  if (!ws) return next();
  const outcome = await c.env.WORKSPACE_LIMIT?.limit({ key: ws });
  if (outcome && !outcome.success) {
    const cors: Record<string, string> = url.pathname.startsWith('/api/r/')
      ? { 'access-control-allow-origin': '*' }
      : {};
    return errorJson(
      429,
      'rate_limited',
      'Temir is receiving more requests for this workspace than it accepts per second. Retry shortly.',
      {},
      { 'retry-after': '10', ...cors },
    );
  }
  return next();
});

// ───────────────────────────── public ─────────────────────────────

app.get('/.well-known/temir-keys.json', async (c) => {
  const signer = await getSigner(c.env.TEMIR_SIGNING_KEY);
  return c.json({ keys: [signer.publicJwk] }, 200, PUBLIC_CORS);
});

app.get('/api/health', async (c) => {
  const signer = await getSigner(c.env.TEMIR_SIGNING_KEY);
  return c.json({
    ok: true,
    issuer: issuerOf(c),
    kid: signer.kid,
    dev_signing_key: usingDevSigningKey(c.env.TEMIR_SIGNING_KEY),
    dev_master_key: usingDevMasterKey(c.env.TEMIR_MASTER_KEY),
    signup: c.env.ALLOW_SIGNUP !== 'false',
    prices_checked_at: PRICES_CHECKED_AT,
    version: c.env.VERSION
      ? {
          id: c.env.VERSION.id,
          tag: c.env.VERSION.tag || null,
          deployed_at: c.env.VERSION.timestamp || null,
        }
      : null,
  });
});

app.post('/api/workspaces', async (c) => {
  if (c.env.ALLOW_SIGNUP === 'false')
    return c.json({ error: 'sign-up is closed on this instance' }, 403);
  const body = (await c.req.json().catch(() => ({}))) as { name?: string };
  const id = newWorkspaceId();
  const { admin_key } = await workspace(c.env, id).init({ id, name: body.name ?? '' });
  return c.json({ workspace: { id, name: body.name ?? 'My workspace' }, admin_key }, 201);
});

app.get('/api/r/:ws/:id', async (c) => {
  const ws = c.req.param('ws');
  if (!/^w[0-9A-Za-z]{11}$/.test(ws)) return c.json({ error: 'not found' }, 404, PUBLIC_CORS);
  const receipt = await workspace(c.env, ws).publicReceipt(c.req.param('id'));
  if (!receipt) return c.json({ error: 'receipt not found' }, 404, PUBLIC_CORS);
  return c.json(receipt, 200, PUBLIC_CORS);
});

// ───────────────────────────── admin ──────────────────────────────

function adminKey(c: C) {
  const parsed = parseKey(keyFromHeaders(c.req.raw.headers));
  return parsed?.kind === 'admin' ? parsed : null;
}

async function admin(c: C, op: AdminOp, input: Record<string, unknown> = {}) {
  const key = adminKey(c);
  if (!key) return c.json({ error: 'missing or malformed admin key (tma_…)' }, 401);
  const result = await workspace(c.env, key.workspace).admin(key.secret, op, input, issuerOf(c));
  return new Response(result.json, {
    status: result.status,
    headers: { 'content-type': 'application/json' },
  });
}

/** Query objects have a null prototype, which the RPC boundary cannot serialize. */
const query = (c: C) => ({ ...c.req.query() }) as Record<string, unknown>;
const body = async (c: C) => (await c.req.json().catch(() => ({}))) as Record<string, unknown>;

app.get('/api/v1/overview', (c) => admin(c, 'overview'));
app.get('/api/v1/workspace', (c) => admin(c, 'workspace.get'));
app.patch('/api/v1/workspace', async (c) => admin(c, 'workspace.update', await body(c)));
app.get('/api/v1/agents', (c) => admin(c, 'agents.list'));
app.post('/api/v1/agents', async (c) => admin(c, 'agents.create', await body(c)));
app.patch('/api/v1/agents/:id', async (c) =>
  admin(c, 'agents.update', { ...(await body(c)), id: c.req.param('id') }),
);
app.delete('/api/v1/agents/:id', (c) => admin(c, 'agents.archive', { id: c.req.param('id') }));
app.post('/api/v1/agents/:id/keys', (c) =>
  admin(c, 'keys.create', { agent_id: c.req.param('id') }),
);
app.delete('/api/v1/keys/:id', (c) => admin(c, 'keys.revoke', { id: c.req.param('id') }));
app.get('/api/v1/routes', (c) => admin(c, 'routes.list'));
app.post('/api/v1/routes', async (c) => admin(c, 'routes.create', await body(c)));
app.patch('/api/v1/routes/:id', async (c) =>
  admin(c, 'routes.update', { ...(await body(c)), id: c.req.param('id') }),
);
app.delete('/api/v1/routes/:id', (c) => admin(c, 'routes.delete', { id: c.req.param('id') }));
app.get('/api/v1/receipts', (c) => admin(c, 'receipts.list', query(c)));
app.get('/api/v1/receipts/:id', (c) => admin(c, 'receipts.get', { id: c.req.param('id') }));
app.get('/api/v1/checkpoint', (c) => admin(c, 'checkpoint'));

app.get('/api/v1/export', async (c) => {
  const key = adminKey(c);
  if (!key) return c.json({ error: 'missing or malformed admin key (tma_…)' }, 401);
  const result = await workspace(c.env, key.workspace).admin(
    key.secret,
    'receipts.export',
    query(c),
    issuerOf(c),
  );
  if (result.status !== 200) {
    return new Response(result.json, {
      status: result.status,
      headers: { 'content-type': 'application/json' },
    });
  }
  const lines = JSON.parse(result.json) as string[];
  return new Response(lines.length ? `${lines.join('\n')}\n` : '', {
    headers: {
      'content-type': 'application/x-ndjson',
      'content-disposition': `attachment; filename="temir-${key.workspace}-receipts.jsonl"`,
    },
  });
});

app.get('/api/v1/live', async (c) => {
  const parsed = parseKey(c.req.query('key'));
  if (!parsed || parsed.kind !== 'admin') return c.text('unauthorized', 401);
  const url = new URL(c.req.url);
  url.searchParams.delete('key');
  url.searchParams.set('secret', parsed.secret);
  return workspace(c.env, parsed.workspace).fetch(new Request(url, c.req.raw));
});

// ───────────────────────────── proxy ──────────────────────────────

function agentKey(c: C) {
  const parsed = parseKey(keyFromHeaders(c.req.raw.headers));
  return parsed?.kind === 'agent' ? parsed : null;
}

function temirHeaders(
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
function upfrontCost(grant: Grant, served: ResolvedRoute | null): Record<string, string> {
  if (grant.kind === 'llm' || !served) return {};
  const cost = computeCost({
    kind: grant.kind,
    tool: grant.tool,
    perCallMicros: served.config.per_call_usd_micros,
    toolPrices: served.config.tool_prices,
  });
  return { 'temir-cost-usd': (cost.usd_micros / 1e6).toFixed(6) };
}

function denied(issuer: string, ws: string, result: Extract<AuthorizeResult, { allow: false }>) {
  const status =
    result.reason === 'budget_exceeded' || result.reason === 'call_cap_exceeded'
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

function outcomeOf(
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

async function readBody(c: C): Promise<ArrayBuffer | null> {
  if (c.req.method === 'GET' || c.req.method === 'HEAD') return null;
  const length = Number(c.req.header('content-length') ?? 0);
  if (length > MAX_BODY) throw new Error('request body too large');
  const buffer = await c.req.arrayBuffer();
  if (buffer.byteLength > MAX_BODY) throw new Error('request body too large');
  return buffer;
}

function parseJson(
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
 * then write the receipt. The client gets the stream immediately.
 */
function meterStream(
  upstream: Response,
  onDone: (digest: string, parser: StreamUsageParser, text: string) => Promise<unknown>,
  keepText = false,
): ReadableStream<Uint8Array> {
  const digest = new StreamDigest();
  const parser = new StreamUsageParser();
  const decoder = new TextDecoder();
  let text = '';
  const transform = new TransformStream<Uint8Array, Uint8Array>({
    async transform(chunk, controller) {
      controller.enqueue(chunk);
      parser.push(chunk);
      if (keepText && text.length < 1_000_000) text += decoder.decode(chunk, { stream: true });
      await digest.update(chunk);
    },
    async flush() {
      parser.finish();
      await onDone(await digest.hex(), parser, text);
    },
  });
  return upstream.body!.pipeThrough(transform);
}

async function proxyHttp(c: C) {
  const key = agentKey(c);
  if (!key)
    return errorJson(
      401,
      'temir_unauthorized',
      'Send your Temir agent key (tmr_…) as the API key.',
    );
  const issuer = issuerOf(c);
  const routeId = c.req.param('route')!;
  const url = new URL(c.req.url);
  const path = url.pathname.slice(`/p/${routeId}`.length) + url.search;

  let buffer: ArrayBuffer | null;
  try {
    buffer = await readBody(c);
  } catch (error) {
    return errorJson(413, 'temir_request_too_large', (error as Error).message);
  }
  const json = parseJson(buffer, c.req.header('content-type'));
  const model = typeof json?.model === 'string' ? json.model : undefined;
  const maxOut = [json?.max_tokens, json?.max_completion_tokens, json?.max_output_tokens].find(
    (v) => typeof v === 'number',
  ) as number | undefined;

  const stub = workspace(c.env, key.workspace);
  const auth = await stub.authorize({
    secret: key.secret,
    route: routeId,
    method: c.req.method,
    target: path.split('?')[0] || '/',
    model,
    requestBytes: buffer?.byteLength ?? 0,
    maxOutputTokens: maxOut,
    requestDigest: buffer?.byteLength ? await sha256(new Uint8Array(buffer)) : undefined,
    issuer,
  });
  if (!auth.ok) return errorJson(auth.status, 'temir_unauthorized', auth.error);
  if (!auth.allow) return denied(issuer, key.workspace, auth);

  const request: OutboundRequest = {
    method: c.req.method,
    path,
    headers: c.req.raw.headers,
    body: buffer,
    json,
  };
  const result = await forward(auth.chain, request);
  const grant: Grant = auth.grant;

  if (!result.response) {
    const settled = await stub.settle({ grant, outcome: outcomeOf(result, false), issuer });
    return errorJson(
      502,
      'temir_upstream_unreachable',
      `Temir could not reach ${result.attempts.map((a) => a.route).join(' or ')} (${result.attempts.map((a) => a.error).join(', ')}).`,
      { receipt_id: grant.id },
      temirHeaders(issuer, key.workspace, grant.id, settled),
    );
  }

  const upstream = result.response;
  const headers = downstreamHeaders(upstream.headers);

  if (isStream(upstream) && upstream.body) {
    for (const [k, v] of Object.entries({
      ...temirHeaders(issuer, key.workspace, grant.id),
      ...upfrontCost(grant, result.served),
    }))
      headers.set(k, v);
    const stream = meterStream(upstream, async (digest, parser) =>
      stub.settle({
        grant,
        outcome: outcomeOf(result, upstream.ok, true),
        usage: parser.usage,
        model: parser.model,
        responseDigest: digest,
        issuer,
      }),
    );
    return new Response(stream, { status: upstream.status, headers });
  }

  const bytes = new Uint8Array(await upstream.arrayBuffer());
  let parsed: ReturnType<typeof usageFromJson> = {};
  if ((upstream.headers.get('content-type') ?? '').includes('json') && bytes.byteLength) {
    try {
      parsed = usageFromJson(JSON.parse(new TextDecoder().decode(bytes)));
    } catch {
      // not JSON after all
    }
  }
  const settled = await stub.settle({
    grant,
    outcome: outcomeOf(result, upstream.ok),
    usage: parsed.usage,
    model: parsed.model,
    responseDigest: await sha256(bytes),
    issuer,
  });
  for (const [k, v] of Object.entries(temirHeaders(issuer, key.workspace, grant.id, settled)))
    headers.set(k, v);
  return new Response(bytes, { status: upstream.status, headers });
}

app.all('/p/:route', proxyHttp);
app.all('/p/:route/*', proxyHttp);

// ─────────────────────────────── MCP ──────────────────────────────

async function proxyMcp(c: C) {
  const key = agentKey(c);
  if (!key)
    return errorJson(
      401,
      'temir_unauthorized',
      'Send your Temir agent key (tmr_…) as a Bearer token.',
    );
  const issuer = issuerOf(c);
  const routeId = c.req.param('route')!;
  const stub = workspace(c.env, key.workspace);
  const url = new URL(c.req.url);
  const path = url.pathname.slice(`/mcp/${routeId}`.length) + url.search;

  const buffer = await readBody(c).catch(() => null);
  const text = buffer ? new TextDecoder().decode(buffer) : '';
  const parsed = c.req.method === 'POST' ? parseMcpRequest(text) : null;
  const call = parsed && !parsed.batch ? toolCallOf(parsed.messages[0]!) : null;

  if (parsed?.batch && parsed.messages.some((m) => m.method === 'tools/call')) {
    return c.json({
      jsonrpc: '2.0',
      id: null,
      error: { code: -32600, message: 'Temir: send tool calls one per request' },
    });
  }

  // Not a tool call: authenticate, pass through, and hide tools the agent may not use.
  if (!call) {
    const resolved = await stub.resolve(key.secret, routeId);
    if (!resolved.ok) return errorJson(resolved.status, 'temir_denied', resolved.error);
    const result = await forward([resolved.route], {
      method: c.req.method,
      path,
      headers: c.req.raw.headers,
      body: buffer,
      json: null,
    });
    if (!result.response)
      return errorJson(502, 'temir_upstream_unreachable', `Temir could not reach ${routeId}.`);
    const headers = downstreamHeaders(result.response.headers);
    const listsTools = parsed?.messages.some((m) => m.method === 'tools/list');
    if (listsTools && resolved.policy.tools !== null) {
      const raw = await result.response.text();
      const filtered = filterToolsList(
        raw,
        result.response.headers.get('content-type') ?? '',
        (tool) => toolAllowed(resolved.policy, routeId, tool),
      );
      return new Response(filtered, { status: result.response.status, headers });
    }
    return new Response(result.response.body, { status: result.response.status, headers });
  }

  const auth = await stub.authorize({
    secret: key.secret,
    route: routeId,
    method: 'POST',
    target: 'tools/call',
    tool: call.name,
    requestBytes: buffer?.byteLength ?? 0,
    requestDigest: buffer?.byteLength ? await sha256(new Uint8Array(buffer)) : undefined,
    issuer,
  });
  if (!auth.ok) return errorJson(auth.status, 'temir_unauthorized', auth.error);
  if (!auth.allow) {
    const receipt: SignedReceipt = auth.receipt;
    const id = receipt.payload.id;
    const message = `Blocked by Temir: ${auth.message} (tool ${call.name}). Receipt ${receiptUrl(issuer, key.workspace, id)}`;
    return c.json(
      blockedToolResult(call.id, message, {
        reason: auth.reason,
        receipt_id: id,
        receipt_url: receiptUrl(issuer, key.workspace, id),
      }),
      200,
      temirHeaders(issuer, key.workspace, id),
    );
  }

  // MCP sessions belong to one server, so tool calls do not fail over.
  const result = await forward(auth.chain.slice(0, 1), {
    method: 'POST',
    path,
    headers: c.req.raw.headers,
    body: buffer,
    json: null,
  });
  const grant = auth.grant;
  if (!result.response) {
    const settled = await stub.settle({ grant, outcome: outcomeOf(result, false), issuer });
    return c.json(
      blockedToolResult(call.id, `Temir could not reach the ${routeId} MCP server.`, {
        receipt_id: grant.id,
      }),
      200,
      temirHeaders(issuer, key.workspace, grant.id, settled),
    );
  }

  const upstream = result.response;
  const contentType = upstream.headers.get('content-type') ?? '';
  const headers = downstreamHeaders(upstream.headers);
  if (isStream(upstream) && upstream.body) {
    for (const [k, v] of Object.entries({
      ...temirHeaders(issuer, key.workspace, grant.id),
      ...upfrontCost(grant, result.served),
    }))
      headers.set(k, v);
    const stream = meterStream(
      upstream,
      async (digest, _parser, seen) =>
        stub.settle({
          grant,
          outcome: outcomeOf(result, upstream.ok && toolCallSucceeded(seen, contentType), true),
          responseDigest: digest,
          issuer,
        }),
      true,
    );
    return new Response(stream, { status: upstream.status, headers });
  }

  const raw = new Uint8Array(await upstream.arrayBuffer());
  const settled = await stub.settle({
    grant,
    outcome: outcomeOf(
      result,
      upstream.ok && toolCallSucceeded(new TextDecoder().decode(raw), contentType),
    ),
    responseDigest: await sha256(raw),
    issuer,
  });
  for (const [k, v] of Object.entries(temirHeaders(issuer, key.workspace, grant.id, settled)))
    headers.set(k, v);
  return new Response(raw, { status: upstream.status, headers });
}

app.all('/mcp/:route', proxyMcp);
app.all('/mcp/:route/*', proxyMcp);

app.notFound((c) => {
  if (c.env.ASSETS && !/^\/(api|p|mcp)\//.test(new URL(c.req.url).pathname))
    return c.env.ASSETS.fetch(c.req.raw);
  return c.json({ error: 'not found' }, 404);
});

app.onError((error, c) => {
  console.error(error);
  return c.json({ error: 'internal error', detail: error.message }, 500);
});

export default app;
