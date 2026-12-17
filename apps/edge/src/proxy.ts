import type { ReceiptAttempt } from 'temir-receipt';

import type { RouteKind } from './policy';
import type { ResolvedRoute } from './types';

/**
 * Statuses after which the next route in the failover chain is tried. 520–527 and 530 are
 * Cloudflare's origin errors: on Cloudflare a fetch to a host that is down or does not resolve
 * answers 530 instead of throwing, so these mean "the provider is unreachable".
 */
export const RETRYABLE = new Set([
  408, 425, 429, 500, 502, 503, 504, 520, 521, 522, 523, 524, 525, 526, 527, 529, 530,
]);

const STRIP_REQUEST = new Set([
  'host',
  'authorization',
  'x-api-key',
  'x-temir-key',
  'content-length',
  'connection',
  'keep-alive',
  'transfer-encoding',
  'upgrade',
  'x-forwarded-for',
  'x-forwarded-proto',
  'x-forwarded-host',
  'x-real-ip',
  'true-client-ip',
]);

const STRIP_RESPONSE = new Set([
  'content-encoding',
  'content-length',
  'transfer-encoding',
  'connection',
  'set-cookie',
]);

export interface OutboundRequest {
  method: string;
  /** Path and query appended to the route's base URL. */
  path: string;
  headers: Headers;
  body: ArrayBuffer | null;
  json: Record<string, unknown> | null;
  /** Output limit to set when the request has none (a hard limit's ceiling counts on it). */
  outputCap?: number;
}

/** Request fields that limit a model call's output, in any of the APIs Temir forwards. */
export const OUTPUT_LIMIT_FIELDS = ['max_tokens', 'max_completion_tokens', 'max_output_tokens'];

/**
 * The field that limits a model call's output on this endpoint, or null when the endpoint makes
 * no output tokens (embeddings, model lists, files). OpenAI's own Chat Completions takes
 * `max_completion_tokens` (its reasoning models refuse `max_tokens`); other OpenAI-compatible
 * providers take `max_tokens`.
 */
export function outputLimitField(
  kind: RouteKind,
  target: string,
  baseUrl: string,
): 'max_tokens' | 'max_completion_tokens' | 'max_output_tokens' | null {
  const path = target.split('?')[0]!.replace(/\/+$/, '');
  if (kind === 'anthropic') return path.endsWith('/messages') ? 'max_tokens' : null;
  if (kind !== 'openai') return null;
  if (path.endsWith('/chat/completions')) {
    let host = '';
    try {
      host = new URL(baseUrl).hostname;
    } catch {
      // not a URL; treat as OpenAI-compatible
    }
    return host === 'api.openai.com' || host.endsWith('.openai.azure.com')
      ? 'max_completion_tokens'
      : 'max_tokens';
  }
  if (path.endsWith('/responses')) return 'max_output_tokens';
  if (path.endsWith('/completions')) return 'max_tokens';
  return null;
}

export interface ForwardResult {
  response: Response | null;
  attempts: ReceiptAttempt[];
  served: ResolvedRoute | null;
  startedAt: number;
}

export function upstreamHeaders(incoming: Headers, route: ResolvedRoute): Headers {
  const headers = new Headers();
  incoming.forEach((value, name) => {
    const lower = name.toLowerCase();
    if (STRIP_REQUEST.has(lower) || lower.startsWith('cf-')) return;
    headers.set(name, value);
  });
  if (route.auth) headers.set(route.auth.header, route.auth.value);
  return headers;
}

export function downstreamHeaders(upstream: Headers): Headers {
  const headers = new Headers();
  upstream.forEach((value, name) => {
    if (!STRIP_RESPONSE.has(name.toLowerCase())) headers.set(name, value);
  });
  return headers;
}

/**
 * Body to send to a given route: applies the route's model rename and asks OpenAI-style
 * streams to include usage, so streamed calls can be priced.
 */
export function bodyFor(route: ResolvedRoute, request: OutboundRequest): BodyInit | null {
  if (!request.body) return null;
  if (!request.json) return request.body;
  let changed = false;
  const json = { ...request.json };
  const model = typeof json.model === 'string' ? json.model : undefined;
  const mapped = model ? route.config.model_map[model] : undefined;
  if (mapped) {
    json.model = mapped;
    changed = true;
  }
  if (request.outputCap && !OUTPUT_LIMIT_FIELDS.some((field) => json[field] !== undefined)) {
    const field = outputLimitField(route.kind, request.path, route.base_url);
    if (field) {
      json[field] = request.outputCap;
      changed = true;
    }
  }
  if (
    route.kind === 'openai' &&
    json.stream === true &&
    request.path.split('?')[0]!.endsWith('/chat/completions')
  ) {
    const options = (json.stream_options ?? {}) as Record<string, unknown>;
    if (options.include_usage !== true) {
      json.stream_options = { ...options, include_usage: true };
      changed = true;
    }
  }
  return changed ? JSON.stringify(json) : request.body;
}

/** Send the request to each route in turn until one answers with a non-retryable status. */
export async function forward(
  chain: ResolvedRoute[],
  request: OutboundRequest,
  fetcher: typeof fetch = fetch,
): Promise<ForwardResult> {
  const attempts: ReceiptAttempt[] = [];
  const startedAt = Date.now();
  for (const [index, route] of chain.entries()) {
    const last = index === chain.length - 1;
    const began = Date.now();
    try {
      const response = await fetcher(`${route.base_url}${request.path}`, {
        method: request.method,
        headers: upstreamHeaders(request.headers, route),
        body: bodyFor(route, request),
        signal: AbortSignal.timeout(route.config.timeout_ms),
        redirect: 'manual',
      });
      attempts.push({ route: route.id, status: response.status, ms: Date.now() - began });
      if (!last && RETRYABLE.has(response.status)) {
        await response.body?.cancel();
        continue;
      }
      return { response, attempts, served: route, startedAt };
    } catch (error) {
      const name = error instanceof Error ? error.name : '';
      attempts.push({
        route: route.id,
        status: 0,
        ms: Date.now() - began,
        error: name === 'TimeoutError' || name === 'AbortError' ? 'timeout' : 'network_error',
      });
    }
  }
  return { response: null, attempts, served: null, startedAt };
}

export function isStream(response: Response): boolean {
  return (response.headers.get('content-type') ?? '').includes('text/event-stream');
}

type DigestStreamLike = WritableStream<ArrayBufferView> & { digest: Promise<ArrayBuffer> };

/**
 * Incremental SHA-256. Workers ship crypto.DigestStream; elsewhere we buffer.
 */
export class StreamDigest {
  private stream?: DigestStreamLike;
  private writer?: WritableStreamDefaultWriter<ArrayBufferView>;
  private chunks: Uint8Array[] = [];

  constructor() {
    const Ctor = (crypto as unknown as { DigestStream?: new (alg: string) => DigestStreamLike })
      .DigestStream;
    if (Ctor) {
      this.stream = new Ctor('SHA-256');
      this.writer = this.stream.getWriter();
    }
  }

  async update(chunk: Uint8Array): Promise<void> {
    if (this.writer) await this.writer.write(chunk);
    else this.chunks.push(chunk);
  }

  async hex(): Promise<string> {
    let digest: ArrayBuffer;
    if (this.writer && this.stream) {
      await this.writer.close();
      digest = await this.stream.digest;
    } else {
      const total = this.chunks.reduce((n, c) => n + c.byteLength, 0);
      const all = new Uint8Array(total);
      let offset = 0;
      for (const c of this.chunks) {
        all.set(c, offset);
        offset += c.byteLength;
      }
      digest = await crypto.subtle.digest('SHA-256', all);
    }
    return `sha256:${[...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('')}`;
  }
}
