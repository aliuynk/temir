import type { ReceiptUsage } from 'temir-receipt';

import type { TextModel } from './catalog';
import type { Env } from './env';
import type { JsonObject, ResolvedRoute } from './types';
import { DEFAULT_ROUTE_CONFIG } from './policy';

/** The route id every Temir-sold model call is recorded under. */
export const MANAGED_ROUTE = 'temir';

export const upstreamReady = (env: Env) => ({
  openrouter: !!env.OPENROUTER_API_KEY,
  fal: !!env.FAL_KEY,
});

// ──────────────────────────── OpenRouter ───────────────────────────

export function openRouterRoute(env: Env): ResolvedRoute {
  return {
    id: MANAGED_ROUTE,
    kind: 'openai',
    base_url: (env.OPENROUTER_BASE_URL || 'https://openrouter.ai/api/v1').replace(/\/+$/, ''),
    config: { ...DEFAULT_ROUTE_CONFIG, timeout_ms: 300_000 },
    auth: { header: 'authorization', value: `Bearer ${env.OPENROUTER_API_KEY ?? ''}` },
  };
}

/**
 * Fields an agent may not set on a Temir-sold call, because they would bill something the
 * published price does not cover: other models to fall back to, paid plugins like web
 * search, or provider choices that ignore the price cap.
 */
const STRIPPED = ['models', 'route', 'plugins', 'web_search_options', 'provider', 'transforms'];

/**
 * The body sent to OpenRouter. The model is renamed to its upstream id, usage is always
 * returned, and `max_price` keeps OpenRouter on providers that charge no more than the cost
 * the published price is built on.
 */
export function openRouterBody(
  model: TextModel,
  json: Record<string, unknown>,
  maxTokens?: number,
): Record<string, unknown> {
  const body: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(json)) if (!STRIPPED.includes(key)) body[key] = value;
  body.model = model.upstream_model;
  // The limit Temir set because the request had none: the call can cost no more than its hold.
  if (maxTokens) body.max_tokens = maxTokens;
  body.usage = { include: true };
  body.provider = {
    max_price: { prompt: model.cost.input, completion: model.cost.output },
    allow_fallbacks: true,
  };
  if (body.stream === true) {
    const options = (body.stream_options ?? {}) as Record<string, unknown>;
    body.stream_options = { ...options, include_usage: true };
  }
  return body;
}

/**
 * What OpenRouter billed for one generation, for a stream that ended before its usage
 * arrived (the client hung up). OpenRouter records a generation a few seconds after it
 * ends, so this asks a few times; null when it never answers.
 */
export async function openRouterGeneration(
  env: Env,
  id: string,
  waits = [1_500, 3_000, 5_000, 8_000],
): Promise<{ usage: ReceiptUsage; costMicros?: number } | null> {
  const base = openRouterRoute(env).base_url;
  for (const wait of waits) {
    await new Promise((resolve) => setTimeout(resolve, wait));
    try {
      const response = await fetch(`${base}/generation?id=${encodeURIComponent(id)}`, {
        headers: { authorization: `Bearer ${env.OPENROUTER_API_KEY ?? ''}` },
        signal: AbortSignal.timeout(5_000),
      });
      if (response.status === 404) continue;
      if (!response.ok) continue;
      const data = ((await response.json()) as { data?: Record<string, unknown> }).data ?? {};
      const count = (...keys: string[]) => {
        for (const key of keys) if (typeof data[key] === 'number') return data[key] as number;
        return 0;
      };
      const input = count('native_tokens_prompt', 'tokens_prompt');
      const output = count('native_tokens_completion', 'tokens_completion');
      const cost = typeof data.total_cost === 'number' ? data.total_cost : 0;
      if (!input && !output && !cost) continue;
      return {
        usage: { input_tokens: input, output_tokens: output },
        ...(cost > 0 ? { costMicros: Math.ceil(cost * 1e6) } : {}),
      };
    } catch {
      // try again
    }
  }
  return null;
}

/** Put Temir's model id back where the upstream wrote its own, so agents see what they asked for. */
export function renameModel(text: string, upstreamId: string, temirId: string): string {
  if (upstreamId === temirId) return text;
  return text.split(`"model":"${upstreamId}`).join(`"model":"${temirId}`);
}

// ─────────────────────────────── fal ───────────────────────────────

const falHeaders = (env: Env) => ({
  authorization: `Key ${env.FAL_KEY ?? ''}`,
  'content-type': 'application/json',
});

export interface FalOutcome {
  ok: boolean;
  status: number;
  output?: JsonObject;
  error?: string;
  ms: number;
}

async function readFal(response: Response, began: number): Promise<FalOutcome> {
  const text = await response.text();
  let body: unknown = null;
  try {
    body = text ? JSON.parse(text) : null;
  } catch {
    // not JSON
  }
  const ms = Date.now() - began;
  if (!response.ok) {
    const detail = (body as { detail?: unknown } | null)?.detail;
    const message =
      typeof detail === 'string'
        ? detail
        : Array.isArray(detail)
          ? detail
              .map((d) => (d as { msg?: string }).msg ?? '')
              .filter(Boolean)
              .join('; ')
          : text.slice(0, 300);
    return {
      ok: false,
      status: response.status,
      error: message || `upstream ${response.status}`,
      ms,
    };
  }
  if (!body || typeof body !== 'object' || Array.isArray(body))
    return { ok: false, status: 502, error: 'upstream sent no JSON', ms };
  return { ok: true, status: response.status, output: body as JsonObject, ms };
}

/** Run a model and wait for the result (images). */
export async function falRun(
  env: Env,
  upstreamModel: string,
  input: Record<string, unknown>,
  fetcher: typeof fetch = fetch,
): Promise<FalOutcome> {
  const began = Date.now();
  try {
    const response = await fetcher(
      `${(env.FAL_RUN_URL || 'https://fal.run').replace(/\/+$/, '')}/${upstreamModel}`,
      {
        method: 'POST',
        headers: falHeaders(env),
        body: JSON.stringify(input),
        signal: AbortSignal.timeout(180_000),
      },
    );
    return await readFal(response, began);
  } catch (error) {
    const name = error instanceof Error ? error.name : '';
    return {
      ok: false,
      status: 0,
      error: name === 'TimeoutError' ? 'timeout' : 'network_error',
      ms: Date.now() - began,
    };
  }
}

export interface FalJob {
  request_id: string;
  status_url: string;
  response_url: string;
}

/** Put a job on fal's queue (video). fal calls `webhook` when it is done. */
export async function falSubmit(
  env: Env,
  upstreamModel: string,
  input: Record<string, unknown>,
  webhook: string,
  fetcher: typeof fetch = fetch,
): Promise<{ ok: true; job: FalJob } | { ok: false; status: number; error: string }> {
  const base = (env.FAL_QUEUE_URL || 'https://queue.fal.run').replace(/\/+$/, '');
  try {
    const response = await fetcher(
      `${base}/${upstreamModel}?fal_webhook=${encodeURIComponent(webhook)}`,
      {
        method: 'POST',
        headers: falHeaders(env),
        body: JSON.stringify(input),
        signal: AbortSignal.timeout(30_000),
      },
    );
    const outcome = await readFal(response, Date.now());
    if (!outcome.ok) return { ok: false, status: outcome.status, error: outcome.error ?? 'error' };
    const job = outcome.output as Partial<FalJob>;
    if (!job.request_id || !job.status_url || !job.response_url)
      return { ok: false, status: 502, error: 'upstream queue answered without a request id' };
    return { ok: true, job: job as FalJob };
  } catch (error) {
    return {
      ok: false,
      status: 0,
      error: error instanceof Error && error.name === 'TimeoutError' ? 'timeout' : 'network_error',
    };
  }
}

/** Where a queued job is: still waiting, or done (successfully or not). */
export async function falPoll(
  env: Env,
  job: FalJob,
  fetcher: typeof fetch = fetch,
): Promise<{ state: 'pending' } | { state: 'done'; outcome: FalOutcome }> {
  const began = Date.now();
  try {
    const status = await fetcher(job.status_url, {
      headers: falHeaders(env),
      signal: AbortSignal.timeout(20_000),
    });
    if (!status.ok) {
      await status.body?.cancel();
      // A missing job is final; anything else is worth asking again later.
      if (status.status === 404 || status.status === 410)
        return {
          state: 'done',
          outcome: {
            ok: false,
            status: status.status,
            error: 'upstream lost the job',
            ms: Date.now() - began,
          },
        };
      return { state: 'pending' };
    }
    const body = (await status.json()) as { status?: string };
    if (body.status !== 'COMPLETED') return { state: 'pending' };
    const result = await fetcher(job.response_url, {
      headers: falHeaders(env),
      signal: AbortSignal.timeout(30_000),
    });
    return { state: 'done', outcome: await readFal(result, began) };
  } catch {
    return { state: 'pending' };
  }
}

// ───────────────────────────── signing ─────────────────────────────

/** HMAC token that proves a webhook URL was made by this instance for this job. */
export async function hookToken(
  masterKey: string | undefined,
  ...parts: string[]
): Promise<string> {
  const key = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(`temir-hook:${masterKey ?? 'dev'}`),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign'],
  );
  const mac = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(parts.join(':')));
  return [...new Uint8Array(mac).slice(0, 16)].map((b) => b.toString(16).padStart(2, '0')).join('');
}
