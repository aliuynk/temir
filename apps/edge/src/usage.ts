import type { ReceiptUsage } from 'temir-receipt';

type Json = Record<string, unknown>;

function num(value: unknown): number | undefined {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0 ? value : undefined;
}

function obj(value: unknown): Json | undefined {
  return value && typeof value === 'object' && !Array.isArray(value) ? (value as Json) : undefined;
}

/**
 * Normalize a provider `usage` object. OpenAI counts cached tokens inside the prompt
 * total; Anthropic reports them separately. Both come out as uncached input, cached
 * input, cache writes and output.
 */
export function normalizeUsage(raw: unknown): ReceiptUsage | undefined {
  const usage = obj(raw);
  if (!usage) return undefined;

  // Anthropic Messages API
  if ('cache_read_input_tokens' in usage || 'cache_creation_input_tokens' in usage) {
    return clean({
      input_tokens: num(usage.input_tokens),
      output_tokens: num(usage.output_tokens),
      cached_input_tokens: num(usage.cache_read_input_tokens),
      cache_write_input_tokens: num(usage.cache_creation_input_tokens),
    });
  }

  // OpenAI Chat Completions
  if ('prompt_tokens' in usage || 'completion_tokens' in usage) {
    const prompt = num(usage.prompt_tokens) ?? 0;
    const cached = num(obj(usage.prompt_tokens_details)?.cached_tokens) ?? 0;
    return clean({
      input_tokens: Math.max(0, prompt - cached),
      output_tokens: num(usage.completion_tokens),
      cached_input_tokens: cached || undefined,
    });
  }

  // OpenAI Responses API, and Anthropic without cache fields
  if ('input_tokens' in usage || 'output_tokens' in usage) {
    const input = num(usage.input_tokens) ?? 0;
    const cached = num(obj(usage.input_tokens_details)?.cached_tokens) ?? 0;
    return clean({
      input_tokens: Math.max(0, input - cached),
      output_tokens: num(usage.output_tokens),
      cached_input_tokens: cached || undefined,
    });
  }
  return undefined;
}

function clean(usage: ReceiptUsage): ReceiptUsage | undefined {
  const entries = Object.entries(usage).filter(([, v]) => v !== undefined);
  return entries.length ? (Object.fromEntries(entries) as ReceiptUsage) : undefined;
}

/** Pull usage and the served model out of a JSON response body. */
export function usageFromJson(body: unknown): {
  usage?: ReceiptUsage;
  model?: string;
  /** OpenRouter only: what the call cost upstream, in micro-dollars (`usage.cost` is USD). */
  costMicros?: number;
  /** The upstream's id for the response, e.g. OpenRouter's `gen-…`. */
  id?: string;
} {
  const root = obj(body);
  if (!root) return {};
  const nested = obj(root.response) ?? obj(root.message);
  const usage = normalizeUsage(root.usage) ?? normalizeUsage(nested?.usage);
  const model =
    typeof root.model === 'string'
      ? root.model
      : typeof nested?.model === 'string'
        ? nested.model
        : undefined;
  const cost = num(obj(root.usage)?.cost);
  return {
    usage,
    model,
    ...(cost !== undefined && cost > 0 ? { costMicros: Math.ceil(cost * 1e6) } : {}),
    ...(typeof root.id === 'string' ? { id: root.id } : {}),
  };
}

/** Merge two partial usages by taking the larger count of each field. */
export function mergeUsage(
  a: ReceiptUsage | undefined,
  b: ReceiptUsage | undefined,
): ReceiptUsage | undefined {
  if (!a) return b;
  if (!b) return a;
  const out: ReceiptUsage = { ...a };
  const counts = [
    'input_tokens',
    'output_tokens',
    'cached_input_tokens',
    'cache_write_input_tokens',
  ] as const;
  for (const key of counts) {
    if (a[key] !== undefined || b[key] !== undefined) out[key] = Math.max(a[key] ?? 0, b[key] ?? 0);
  }
  return out;
}

/**
 * Incremental parser for server-sent event streams from LLM providers. It looks only
 * at `data:` lines that mention usage or model, so it stays cheap on long streams.
 */
export class StreamUsageParser {
  private buffer = '';
  private decoder = new TextDecoder();
  usage: ReceiptUsage | undefined;
  model: string | undefined;
  costMicros: number | undefined;
  id: string | undefined;

  push(chunk: Uint8Array): void {
    this.buffer += this.decoder.decode(chunk, { stream: true });
    let newline = this.buffer.indexOf('\n');
    while (newline !== -1) {
      this.line(this.buffer.slice(0, newline));
      this.buffer = this.buffer.slice(newline + 1);
      newline = this.buffer.indexOf('\n');
    }
    // Guard against a provider that never sends a newline.
    if (this.buffer.length > 1_000_000) this.buffer = '';
  }

  finish(): void {
    this.buffer += this.decoder.decode();
    if (this.buffer) this.line(this.buffer);
    this.buffer = '';
  }

  private line(raw: string): void {
    const line = raw.trim();
    if (!line.startsWith('data:')) return;
    const data = line.slice(5).trim();
    if (!data || data === '[DONE]') return;
    const interesting =
      data.includes('usage') || (!(this.model && this.id) && data.includes('"model"'));
    if (!interesting) return;
    try {
      const parsed = usageFromJson(JSON.parse(data));
      this.usage = mergeUsage(this.usage, parsed.usage);
      this.model ??= parsed.model;
      this.id ??= parsed.id;
      if (parsed.costMicros) this.costMicros = Math.max(this.costMicros ?? 0, parsed.costMicros);
    } catch {
      // Not JSON; ignore.
    }
  }
}
