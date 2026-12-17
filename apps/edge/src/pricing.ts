import type { ReceiptCost, ReceiptUsage } from 'temir-receipt';

/**
 * List prices in USD per 1M tokens, standard tier, short context.
 * Because 1 USD per 1M tokens is exactly 1 micro-dollar per token, these numbers are
 * also micro-dollars per token, which keeps the arithmetic exact.
 *
 * Checked against the providers' public pricing pages on 2026-12-05. Prices change:
 * a route can override any model in its `model_prices`.
 */
export interface ModelPrice {
  input: number;
  output: number;
  /** Price for input tokens served from the prompt cache. Defaults to 10% of input. */
  cached_input?: number;
  /** Price for input tokens written to the prompt cache. Defaults to 125% of input. */
  cache_write?: number;
}

export const PRICES_CHECKED_AT = '2026-12-05';

export const MODEL_PRICES: Record<string, ModelPrice> = {
  // Anthropic
  'claude-fable-5-2': { input: 8, output: 40, cached_input: 0.2 },
  'claude-fable-5-1': { input: 10, output: 50 },
  'claude-fable-5': { input: 10, output: 50 },
  'claude-opus-5-5': { input: 4, output: 20, cached_input: 0.2 },
  'claude-opus-5': { input: 5, output: 25 },
  'claude-opus-4-8': { input: 5, output: 25 },
  'claude-opus-4-7': { input: 5, output: 25 },
  'claude-opus-4-6': { input: 5, output: 25 },
  'claude-sonnet-5-5': { input: 2, output: 10, cached_input: 0.1 },
  'claude-sonnet-5': { input: 2, output: 10 },
  'claude-sonnet-4-6': { input: 3, output: 15 },
  'claude-haiku-5-5': { input: 0.1, output: 0.5 },
  'claude-haiku-4-5': { input: 1, output: 5 },

  // OpenAI
  'gpt-6.2-astra': { input: 8, output: 40, cached_input: 0.4 },
  'gpt-6.2-sol': { input: 2, output: 10, cached_input: 0.1 },
  'gpt-6.1-sol': { input: 2, output: 10, cached_input: 0.1 },
  'gpt-6.1-terra': { input: 1, output: 5, cached_input: 0.05 },
  'gpt-6-astra': { input: 10, output: 50, cached_input: 1 },
  'gpt-6-sol': { input: 2, output: 10, cached_input: 0.2 },
  'gpt-6-luna': { input: 0.1, output: 0.5, cached_input: 0.01 },
  'gpt-5.6-sol': { input: 5, output: 30, cached_input: 0.5 },
  'gpt-5.6-terra': { input: 2, output: 12, cached_input: 0.2 },
  'gpt-5.6-luna': { input: 0.2, output: 1.2, cached_input: 0.02 },
  'gpt-5.5-pro': { input: 30, output: 180 },
  'gpt-5.5': { input: 5, output: 30, cached_input: 0.5 },
  'gpt-5.4-pro': { input: 30, output: 180 },
  'gpt-5.4-mini': { input: 0.75, output: 4.5, cached_input: 0.075 },
  'gpt-5.4-nano': { input: 0.2, output: 1.25, cached_input: 0.02 },
  'gpt-5.4': { input: 2.5, output: 15, cached_input: 0.25 },
  'gpt-5.2-pro': { input: 21, output: 168 },
  'gpt-5.2': { input: 1.75, output: 14, cached_input: 0.175 },
  'gpt-5.1': { input: 1.25, output: 10, cached_input: 0.125 },
  'gpt-5-pro': { input: 15, output: 120 },
  'gpt-5-mini': { input: 0.25, output: 2, cached_input: 0.025 },
  'gpt-5-nano': { input: 0.05, output: 0.4, cached_input: 0.005 },
  'gpt-5': { input: 1.25, output: 10, cached_input: 0.125 },
  'gpt-4.1-mini': { input: 0.4, output: 1.6, cached_input: 0.1 },
  'gpt-4.1': { input: 2, output: 8, cached_input: 0.5 },
  'gpt-4o-mini': { input: 0.15, output: 0.6, cached_input: 0.075 },
  'gpt-4o': { input: 2.5, output: 10, cached_input: 1.25 },
  'o3-pro': { input: 20, output: 80 },
  o3: { input: 2, output: 8, cached_input: 0.5 },
  // Embeddings bill input only.
  'text-embedding-3-large': { input: 0.13, output: 0 },
  'text-embedding-3-small': { input: 0.02, output: 0 },
};

const KNOWN_IDS = Object.keys(MODEL_PRICES).sort((a, b) => b.length - a.length);

/**
 * Find the price for a model id. Handles vendor prefixes ("openai/gpt-5"), dated
 * snapshots ("gpt-4o-2024-08-06") and route overrides, longest match first.
 */
export function findPrice(
  model: string | undefined,
  overrides: Record<string, ModelPrice> = {},
): ModelPrice | undefined {
  if (!model) return undefined;
  const id = model.toLowerCase().split('/').pop() ?? model.toLowerCase();
  if (overrides[model]) return overrides[model];
  if (overrides[id]) return overrides[id];
  if (MODEL_PRICES[id]) return MODEL_PRICES[id];
  const withoutDate = id.replace(/-\d{4}-?\d{2}-?\d{2}$/, '').replace(/@\d{8}$/, '');
  if (MODEL_PRICES[withoutDate]) return MODEL_PRICES[withoutDate];
  const prefix = KNOWN_IDS.find((known) => id.startsWith(`${known}-`));
  return prefix ? MODEL_PRICES[prefix] : undefined;
}

export function tokenCost(usage: ReceiptUsage, price: ModelPrice): number {
  const input = usage.input_tokens ?? 0;
  const output = usage.output_tokens ?? 0;
  const cached = usage.cached_input_tokens ?? 0;
  const written = usage.cache_write_input_tokens ?? 0;
  const micros =
    input * price.input +
    output * price.output +
    cached * (price.cached_input ?? price.input * 0.1) +
    written * (price.cache_write ?? price.input * 1.25);
  return Math.round(micros);
}

export interface PricingContext {
  /** Generations are priced by the catalogue, never here; they count as flat-priced calls. */
  kind: 'llm' | 'tool' | 'http' | 'generation';
  model?: string;
  tool?: string;
  usage?: ReceiptUsage;
  modelPrices?: Record<string, ModelPrice>;
  perCallMicros?: number | null;
  toolPrices?: Record<string, number>;
}

export function computeCost(ctx: PricingContext): ReceiptCost {
  if (ctx.kind === 'llm') {
    if (!ctx.usage) {
      return ctx.perCallMicros
        ? { usd_micros: ctx.perCallMicros, basis: 'per_call' }
        : { usd_micros: 0, basis: 'none' };
    }
    const price = findPrice(ctx.model, ctx.modelPrices);
    if (!price)
      return {
        usd_micros: ctx.perCallMicros ?? 0,
        basis: ctx.perCallMicros ? 'per_call' : 'unpriced',
      };
    return { usd_micros: tokenCost(ctx.usage, price), basis: 'tokens' };
  }
  const toolPrice = ctx.tool ? findToolPrice(ctx.tool, ctx.toolPrices) : undefined;
  const flat = toolPrice ?? ctx.perCallMicros ?? 0;
  return { usd_micros: flat, basis: flat > 0 ? 'per_call' : 'none' };
}

/**
 * The cost Temir can be sure a call will at least incur, used to refuse calls that
 * would certainly cross a budget. For LLM calls that is the input side: roughly four
 * bytes of request body per token.
 */
export function minimumCost(ctx: PricingContext & { requestBytes: number }): number {
  if (ctx.kind === 'llm') {
    const price = findPrice(ctx.model, ctx.modelPrices);
    if (!price) return 0;
    return Math.round((ctx.requestBytes / 4) * price.input);
  }
  return computeCost(ctx).usd_micros;
}

/** Upper bound for a call when the request names its output cap; used for per-call caps. */
export function maximumCost(
  ctx: PricingContext & { requestBytes: number; maxOutputTokens?: number },
): number | undefined {
  if (ctx.kind !== 'llm') return computeCost(ctx).usd_micros;
  const price = findPrice(ctx.model, ctx.modelPrices);
  if (!price || !ctx.maxOutputTokens) return undefined;
  return Math.round((ctx.requestBytes / 4) * price.input + ctx.maxOutputTokens * price.output);
}

/** Output a model call may produce under a hard limit when the request sets no limit: Temir sets it. */
export const HARD_DEFAULT_OUTPUT = 16_384;
/** Under a hard limit, a call the budget cannot pay this much output for is refused, not cut short. */
export const HARD_MIN_OUTPUT = 256;

/**
 * The dearest rate an input token can be billed at under `price`, as `tokenCost` bills it: plain,
 * read from the cache or written to it. A hard limit counts every input token at this rate.
 */
export function inputCeilingRate(price: ModelPrice): number {
  return Math.max(
    price.input,
    price.cached_input ?? price.input * 0.1,
    price.cache_write ?? price.input * 1.25,
  );
}

/**
 * The most a model call can be billed: every input token at the dearest input rate and every
 * choice using all its output. `inputTokens` comes from `inputTokenBound`, which never counts
 * fewer tokens than the provider can.
 */
export function ceilingCost(
  price: ModelPrice,
  inputTokens: number,
  outputTokens: number,
  choices = 1,
): number {
  return Math.ceil(inputTokens * inputCeilingRate(price) + choices * outputTokens * price.output);
}

/** How many output tokens `room` pays for once the input is covered at its dearest rate. */
export function affordableOutputTokens(
  price: ModelPrice,
  inputTokens: number,
  room: number,
  choices = 1,
): number {
  if (price.output <= 0) return Number.POSITIVE_INFINITY;
  const spare = room - ceilingCost(price, inputTokens, 0, choices);
  return Math.max(0, Math.floor(spare / (choices * price.output)));
}

/** A tool's price: an exact entry wins, then the longest matching `*` pattern (e.g. `search_*`). */
export function findToolPrice(
  tool: string,
  prices: Record<string, number> | undefined,
): number | undefined {
  if (!prices) return undefined;
  if (Object.hasOwn(prices, tool)) return prices[tool];
  let best: { length: number; price: number } | undefined;
  for (const [pattern, price] of Object.entries(prices)) {
    if (!pattern.includes('*')) continue;
    const re = new RegExp(
      `^${pattern
        .split('*')
        .map((part) => part.replace(/[.+?^${}()|[\]\\]/g, '\\$&'))
        .join('.*')}$`,
    );
    if (re.test(tool) && (!best || pattern.length > best.length))
      best = { length: pattern.length, price };
  }
  return best?.price;
}
