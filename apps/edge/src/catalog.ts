import type { ReceiptCost, ReceiptUsage } from 'temir-receipt';

import type { ModelPrice } from './pricing';
import { tokenCost } from './pricing';

/**
 * Models Temir sells on its own upstream accounts, under one Temir key and the workspace's
 * prepaid credit. Temir runs no models: text goes to OpenRouter, images and video to fal,
 * and Temir bills the upstream list price plus MARKUP_BPS.
 *
 * Upstream prices were read from openrouter.ai model pages and fal.ai on 2026-12-07.
 * `GET /api/ops/catalog-check` compares them with the live upstream prices once the
 * upstream keys are set. Text calls also carry OpenRouter's `max_price`, so a provider that
 * charges more than the listed cost is never used.
 */
export const CATALOG_CHECKED_AT = '2026-12-07';

/** Temir's share on top of the upstream list price, in basis points (2,000 = 20%). */
export const MARKUP_BPS = 2_000;

export const markup = (micros: number) => micros * (1 + MARKUP_BPS / 10_000);

export type ModelKind = 'text' | 'image' | 'video';
export type Upstream = 'openrouter' | 'fal';

interface BaseModel {
  /** Temir's model id, what the agent sends as `model`. */
  id: string;
  name: string;
  vendor: string;
  kind: ModelKind;
  summary: string;
  upstream: Upstream;
  /** The model's id at the upstream. */
  upstream_model: string;
}

export interface TextModel extends BaseModel {
  kind: 'text';
  context?: number;
  /** Upstream list price in USD per 1M tokens, which is also micro-dollars per token. */
  cost: { input: number; output: number; cached_input?: number };
}

export interface MediaQuote {
  /** The input sent upstream: validated, with every price-relevant field made explicit. */
  input: Record<string, unknown>;
  /** Units the request can produce at most. Images are billed by what comes back. */
  units: number;
  /** Upstream list price of one unit, micro-dollars. */
  unit_cost: number;
  /** What decided the price, shown on the receipt page and in the API answer. */
  variant: string;
}

export interface MediaModel extends BaseModel {
  kind: 'image' | 'video';
  unit: 'image' | 'second';
  /** Images come back in the same request; video goes through fal's queue. */
  mode: 'sync' | 'queue';
  /** Upstream list price per unit for each priced variant, micro-dollars. */
  prices: { variant: string; unit_cost: number }[];
  /** Documented input fields, for the catalogue page. */
  params: { name: string; values: string; default: string }[];
  /** Validate and complete an input, or say what is wrong with it. */
  quote(input: Record<string, unknown>): MediaQuote | { error: string };
  /** Units actually produced, read from the upstream output. */
  produced(output: Record<string, unknown>, quote: MediaQuote): number;
}

export type CatalogModel = TextModel | MediaModel;

// ───────────────────────────── helpers ─────────────────────────────

class InputError extends Error {}

function int(value: unknown, name: string, min: number, max: number, fallback: number): number {
  if (value === undefined || value === null) return fallback;
  const n = typeof value === 'string' && value.trim() !== '' ? Number(value) : value;
  if (typeof n !== 'number' || !Number.isInteger(n) || n < min || n > max)
    throw new InputError(`${name} must be a whole number from ${min} to ${max}`);
  return n;
}

function oneOf<T extends string>(
  value: unknown,
  name: string,
  allowed: readonly T[],
  fallback: T,
): T {
  if (value === undefined || value === null) return fallback;
  if (typeof value !== 'string' || !allowed.includes(value as T))
    throw new InputError(`${name} must be one of ${allowed.join(', ')}`);
  return value as T;
}

function bool(value: unknown, name: string, fallback: boolean): boolean {
  if (value === undefined || value === null) return fallback;
  if (typeof value !== 'boolean') throw new InputError(`${name} must be true or false`);
  return value;
}

function prompt(input: Record<string, unknown>): string {
  const value = input.prompt;
  if (typeof value !== 'string' || !value.trim()) throw new InputError('prompt is required');
  if (value.length > 20_000) throw new InputError('prompt is longer than 20,000 characters');
  return value;
}

/** Fields that change what the upstream bills or turn off its safety checks are not passed on. */
const NEVER_FORWARD = new Set([
  'sync_mode',
  'enable_safety_checker',
  'safety_tolerance',
  'webhook_url',
  'fal_webhook',
]);

function passThrough(input: Record<string, unknown>, priced: string[]): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(input)) {
    if (NEVER_FORWARD.has(key) || priced.includes(key)) continue;
    out[key] = value;
  }
  return out;
}

const UP_TO_1MP = [
  'square_hd',
  'square',
  'portrait_4_3',
  'portrait_16_9',
  'landscape_4_3',
  'landscape_16_9',
] as const;

/** An image size that stays within `maxPixels`: a preset, or {width, height}. */
function imageSize(
  value: unknown,
  presets: readonly string[],
  maxPixels: number,
  fallback: string,
): string | { width: number; height: number } {
  if (value === undefined || value === null) return fallback;
  if (typeof value === 'string') {
    if (!presets.includes(value))
      throw new InputError(`image_size must be one of ${presets.join(', ')} or {width, height}`);
    return value;
  }
  if (typeof value === 'object' && !Array.isArray(value)) {
    const { width, height } = value as { width?: unknown; height?: unknown };
    const w = int(width, 'image_size.width', 256, 2048, 0);
    const h = int(height, 'image_size.height', 256, 2048, 0);
    if (w * h > maxPixels)
      throw new InputError(
        `image_size is larger than this model's priced size (${(maxPixels / 1_048_576).toFixed(0)} MP)`,
      );
    return { width: w, height: h };
  }
  throw new InputError('image_size must be a preset name or {width, height}');
}

const countImages = (output: Record<string, unknown>) =>
  Array.isArray(output.images) ? output.images.length : 0;

function mediaQuote(
  build: (input: Record<string, unknown>) => MediaQuote,
): (input: Record<string, unknown>) => MediaQuote | { error: string } {
  return (input) => {
    try {
      return build(input);
    } catch (error) {
      if (error instanceof InputError) return { error: error.message };
      throw error;
    }
  };
}

// ───────────────────────────── catalogue ───────────────────────────

const TEXT: TextModel[] = [
  {
    id: 'anthropic/claude-opus-5.5',
    name: 'Claude Opus 5.5',
    vendor: 'Anthropic',
    kind: 'text',
    summary: "Anthropic's most capable model for long agent runs and hard reasoning.",
    upstream: 'openrouter',
    upstream_model: 'anthropic/claude-opus-5.5',
    context: 1_000_000,
    cost: { input: 4, output: 20, cached_input: 0.2 },
  },
  {
    id: 'anthropic/claude-sonnet-5.5',
    name: 'Claude Sonnet 5.5',
    vendor: 'Anthropic',
    kind: 'text',
    summary: 'Strong coding and tool use at a mid-range price.',
    upstream: 'openrouter',
    upstream_model: 'anthropic/claude-sonnet-5.5',
    context: 1_000_000,
    cost: { input: 2, output: 10, cached_input: 0.1 },
  },
  {
    id: 'anthropic/claude-haiku-5.5',
    name: 'Claude Haiku 5.5',
    vendor: 'Anthropic',
    kind: 'text',
    summary: 'Fast and cheap, for routing, extraction and high-volume steps.',
    upstream: 'openrouter',
    upstream_model: 'anthropic/claude-haiku-5.5',
    context: 1_000_000,
    cost: { input: 0.1, output: 0.5, cached_input: 0.01 },
  },
  {
    id: 'openai/gpt-6.2-sol',
    name: 'GPT-6.2 Sol',
    vendor: 'OpenAI',
    kind: 'text',
    summary: "OpenAI's general model for agents and chat.",
    upstream: 'openrouter',
    upstream_model: 'openai/gpt-6.2-sol',
    cost: { input: 2, output: 10, cached_input: 0.1 },
  },
  {
    id: 'openai/gpt-6-luna',
    name: 'GPT-6 Luna',
    vendor: 'OpenAI',
    kind: 'text',
    summary: "OpenAI's small, low-cost model.",
    upstream: 'openrouter',
    upstream_model: 'openai/gpt-6-luna',
    context: 1_100_000,
    cost: { input: 0.1, output: 0.5, cached_input: 0.01 },
  },
  {
    id: 'google/gemini-4-neon',
    name: 'Gemini 4 Neon',
    vendor: 'Google',
    kind: 'text',
    summary: "Google's frontier model with a 1M-token context.",
    upstream: 'openrouter',
    upstream_model: 'google/gemini-4-neon',
    context: 1_000_000,
    cost: { input: 3, output: 15, cached_input: 0.15 },
  },
  {
    id: 'google/gemini-3.8-flash',
    name: 'Gemini 3.8 Flash',
    vendor: 'Google',
    kind: 'text',
    summary: 'Fast multimodal model at a low price.',
    upstream: 'openrouter',
    upstream_model: 'google/gemini-3.8-flash',
    cost: { input: 0.75, output: 3.75 },
  },
  {
    id: 'deepseek/deepseek-v4.1-flash',
    name: 'DeepSeek V4.1 Flash',
    vendor: 'DeepSeek',
    kind: 'text',
    summary: 'The most used open-weight model on OpenRouter this month.',
    upstream: 'openrouter',
    upstream_model: 'deepseek/deepseek-v4.1-flash',
    context: 1_000_000,
    cost: { input: 0.3, output: 1.2 },
  },
];

const MEDIA: MediaModel[] = [
  {
    id: 'black-forest-labs/flux-schnell',
    name: 'FLUX.1 [schnell]',
    vendor: 'Black Forest Labs',
    kind: 'image',
    summary: 'Images in about a second, for drafts and thumbnails.',
    upstream: 'fal',
    upstream_model: 'fal-ai/flux/schnell',
    unit: 'image',
    mode: 'sync',
    prices: [{ variant: 'up to 1 MP', unit_cost: 3_000 }],
    params: [
      { name: 'prompt', values: 'text', default: 'required' },
      {
        name: 'image_size',
        values: `${UP_TO_1MP.join(', ')} or {width, height} up to 1 MP`,
        default: 'landscape_4_3',
      },
      { name: 'num_images', values: '1–4', default: '1' },
      { name: 'seed', values: 'integer', default: 'random' },
    ],
    quote: mediaQuote((input) => {
      const n = int(input.num_images, 'num_images', 1, 4, 1);
      return {
        input: {
          ...passThrough(input, ['prompt', 'image_size', 'num_images']),
          prompt: prompt(input),
          image_size: imageSize(input.image_size, UP_TO_1MP, 1_048_576, 'landscape_4_3'),
          num_images: n,
        },
        units: n,
        unit_cost: 3_000,
        variant: 'up to 1 MP',
      };
    }),
    produced: countImages,
  },
  {
    id: 'black-forest-labs/flux-2-pro',
    name: 'FLUX.2 [pro]',
    vendor: 'Black Forest Labs',
    kind: 'image',
    summary: 'Photorealistic images with accurate text and detail.',
    upstream: 'fal',
    upstream_model: 'fal-ai/flux-2-pro',
    unit: 'image',
    mode: 'sync',
    prices: [{ variant: 'up to 1 MP', unit_cost: 30_000 }],
    params: [
      { name: 'prompt', values: 'text', default: 'required' },
      {
        name: 'image_size',
        values: `${UP_TO_1MP.join(', ')} or {width, height} up to 1 MP`,
        default: 'landscape_4_3',
      },
      { name: 'seed', values: 'integer', default: 'random' },
      { name: 'output_format', values: 'jpeg, png', default: 'jpeg' },
    ],
    quote: mediaQuote((input) => ({
      input: {
        ...passThrough(input, ['prompt', 'image_size', 'num_images']),
        prompt: prompt(input),
        image_size: imageSize(input.image_size, UP_TO_1MP, 1_048_576, 'landscape_4_3'),
      },
      units: 1,
      unit_cost: 30_000,
      variant: 'up to 1 MP',
    })),
    produced: countImages,
  },
  {
    id: 'google/nano-banana-2',
    name: 'Nano Banana 2',
    vendor: 'Google',
    kind: 'image',
    summary: "Google's image model, strong at edits, text in images and consistency.",
    upstream: 'fal',
    upstream_model: 'fal-ai/nano-banana-2',
    unit: 'image',
    mode: 'sync',
    prices: [
      { variant: '1K', unit_cost: 80_000 },
      { variant: '2K', unit_cost: 120_000 },
      { variant: '4K', unit_cost: 160_000 },
    ],
    params: [
      { name: 'prompt', values: 'text', default: 'required' },
      { name: 'resolution', values: '0.5K, 1K, 2K, 4K', default: '1K' },
      { name: 'aspect_ratio', values: 'auto, 1:1, 16:9, 9:16, 4:3, 3:4, …', default: 'auto' },
      { name: 'num_images', values: '1–4', default: '1' },
    ],
    quote: mediaQuote((input) => {
      const n = int(input.num_images, 'num_images', 1, 4, 1);
      const resolution = oneOf(input.resolution, 'resolution', ['0.5K', '1K', '2K', '4K'], '1K');
      const unit_cost = resolution === '4K' ? 160_000 : resolution === '2K' ? 120_000 : 80_000;
      return {
        input: {
          ...passThrough(input, ['prompt', 'num_images', 'resolution', 'limit_generations']),
          prompt: prompt(input),
          num_images: n,
          resolution,
          // Without this the model may return more images than asked for.
          limit_generations: true,
        },
        units: n,
        unit_cost,
        variant: resolution === '0.5K' ? '1K' : resolution,
      };
    }),
    produced: countImages,
  },
  {
    id: 'bytedance/seedream-5-lite',
    name: 'Seedream 5.0 Lite',
    vendor: 'ByteDance',
    kind: 'image',
    summary: 'High-resolution images at a low flat price.',
    upstream: 'fal',
    upstream_model: 'bytedance/seedream/v5/lite/text-to-image',
    unit: 'image',
    mode: 'sync',
    prices: [{ variant: 'up to 4 MP', unit_cost: 35_000 }],
    params: [
      { name: 'prompt', values: 'text', default: 'required' },
      {
        name: 'image_size',
        values: `auto_2K, ${UP_TO_1MP.join(', ')} or {width, height} up to 4 MP`,
        default: 'auto_2K',
      },
      { name: 'num_images', values: '1–4', default: '1' },
    ],
    quote: mediaQuote((input) => {
      const n = int(input.num_images, 'num_images', 1, 4, 1);
      return {
        input: {
          ...passThrough(input, [
            'prompt',
            'image_size',
            'num_images',
            'max_images',
            'sequential_image_generation',
          ]),
          prompt: prompt(input),
          image_size: imageSize(input.image_size, ['auto_2K', ...UP_TO_1MP], 4_194_304, 'auto_2K'),
          num_images: n,
          // One image per generation, so the count (and the price) is known up front.
          max_images: 1,
          sequential_image_generation: 'disabled',
        },
        units: n,
        unit_cost: 35_000,
        variant: 'up to 4 MP',
      };
    }),
    produced: countImages,
  },
  {
    id: 'kling/kling-3-pro',
    name: 'Kling 3 Pro',
    vendor: 'Kuaishou',
    kind: 'video',
    summary: 'Cinematic text-to-video with native sound, 3 to 15 seconds.',
    upstream: 'fal',
    upstream_model: 'fal-ai/kling-video/v3/pro/text-to-video',
    unit: 'second',
    mode: 'queue',
    prices: [
      { variant: 'with audio', unit_cost: 168_000 },
      { variant: 'no audio', unit_cost: 112_000 },
    ],
    params: [
      { name: 'prompt', values: 'text', default: 'required' },
      { name: 'duration', values: '3–15 seconds', default: '5' },
      { name: 'generate_audio', values: 'true, false', default: 'true' },
      { name: 'aspect_ratio', values: '16:9, 9:16, 1:1', default: '16:9' },
    ],
    quote: mediaQuote((input) => {
      const seconds = int(input.duration, 'duration', 3, 15, 5);
      const audio = bool(input.generate_audio, 'generate_audio', true);
      return {
        input: {
          ...passThrough(input, ['prompt', 'duration', 'generate_audio', 'multi_prompt']),
          prompt: prompt(input),
          duration: String(seconds),
          generate_audio: audio,
          aspect_ratio: oneOf(input.aspect_ratio, 'aspect_ratio', ['16:9', '9:16', '1:1'], '16:9'),
        },
        units: seconds,
        unit_cost: audio ? 168_000 : 112_000,
        variant: audio ? 'with audio' : 'no audio',
      };
    }),
    produced: (_output, quote) => quote.units,
  },
  {
    id: 'alibaba/wan-3',
    name: 'Wan 3.0',
    vendor: 'Alibaba',
    kind: 'video',
    summary: 'Open-weight video model with sound, up to 1080p.',
    upstream: 'fal',
    upstream_model: 'alibaba/wan-3.0/text-to-video',
    unit: 'second',
    mode: 'queue',
    prices: [
      { variant: '720p', unit_cost: 100_000 },
      { variant: '1080p', unit_cost: 200_000 },
    ],
    params: [
      { name: 'prompt', values: 'text', default: 'required' },
      { name: 'duration', values: '2–15 seconds', default: '5' },
      { name: 'resolution', values: '480p, 720p, 1080p', default: '720p' },
      { name: 'aspect_ratio', values: 'adaptive, 16:9, 4:3, 1:1, 3:4, 9:16', default: 'adaptive' },
    ],
    quote: mediaQuote((input) => {
      const seconds = int(input.duration, 'duration', 2, 15, 5);
      const resolution = oneOf(input.resolution, 'resolution', ['480p', '720p', '1080p'], '720p');
      return {
        input: {
          ...passThrough(input, ['prompt', 'duration', 'resolution']),
          prompt: prompt(input),
          duration: seconds,
          resolution,
        },
        units: seconds,
        unit_cost: resolution === '1080p' ? 200_000 : 100_000,
        variant: resolution === '1080p' ? '1080p' : '720p',
      };
    }),
    produced: (_output, quote) => quote.units,
  },
  {
    id: 'minimax/h3-max',
    name: 'MiniMax H3 Max',
    vendor: 'MiniMax',
    kind: 'video',
    summary: 'Good motion at the lowest price per second in the catalogue.',
    upstream: 'fal',
    upstream_model: 'minimax/h3-max/text-to-video',
    unit: 'second',
    mode: 'queue',
    prices: [{ variant: '768p', unit_cost: 80_000 }],
    params: [
      { name: 'prompt', values: 'text', default: 'required' },
      { name: 'duration', values: '3–10 seconds', default: '5' },
      { name: 'resolution', values: '480P, 768P', default: '768P' },
      { name: 'aspect_ratio', values: '21:9, 16:9, 4:3, 1:1, 3:4, 9:16', default: '16:9' },
    ],
    quote: mediaQuote((input) => {
      const seconds = int(input.duration, 'duration', 3, 10, 5);
      return {
        input: {
          ...passThrough(input, ['prompt', 'duration', 'resolution']),
          prompt: prompt(input),
          duration: seconds,
          resolution: oneOf(input.resolution, 'resolution', ['480P', '768P'], '768P'),
        },
        units: seconds,
        unit_cost: 80_000,
        variant: '768p',
      };
    }),
    produced: (_output, quote) => quote.units,
  },
];

export const CATALOG: CatalogModel[] = [...TEXT, ...MEDIA];
const BY_ID = new Map(CATALOG.map((m) => [m.id, m]));

export function findModel(id: unknown): CatalogModel | undefined {
  return typeof id === 'string' ? BY_ID.get(id.trim()) : undefined;
}

// ───────────────────────────── prices ──────────────────────────────

/** What Temir charges per token for a text model, USD per 1M tokens. */
export function textPrice(
  model: TextModel,
): Required<Pick<ModelPrice, 'input' | 'output' | 'cached_input' | 'cache_write'>> {
  return {
    input: markup(model.cost.input),
    output: markup(model.cost.output),
    // Without a published cache price, cached tokens are billed as ordinary input.
    cached_input: markup(model.cost.cached_input ?? model.cost.input),
    cache_write: markup(model.cost.input),
  };
}

/** What Temir charges per unit, integer micro-dollars. */
export const unitPrice = (unitCost: number) => Math.round(markup(unitCost));

/** Temir's charge for a finished text call. */
export function textCharge(model: TextModel, usage: ReceiptUsage | undefined): ReceiptCost {
  if (!usage) return { usd_micros: 0, basis: 'none' };
  return { usd_micros: tokenCost(usage, textPrice(model)), basis: 'tokens' };
}

/** The least a text call costs, from the request size (about four bytes per token). */
export function textMinimum(model: TextModel, requestBytes: number): number {
  return Math.round((requestBytes / 4) * textPrice(model).input);
}

/** Output a Temir-sold text call may produce when the request sets no limit: Temir sets it. */
export const DEFAULT_MAX_OUTPUT = 16_384;
/** A call whose credit cannot pay for this much output is refused rather than cut to nothing. */
export const MIN_OUTPUT = 256;
/** Tokens counted for each image: more than any listed model bills for one. */
export const IMAGE_TOKENS = 5_000;
/** Provider-side prompt overhead (chat template, tool-use instructions) counted on every call. */
export const PROMPT_OVERHEAD_TOKENS = 1_000;
const UNBOUNDED_PARTS = new Set([
  'input_audio',
  'audio',
  'file',
  'input_file',
  'video_url',
  'input_video',
]);
const IMAGE_PARTS = new Set(['image_url', 'image', 'input_image']);

/**
 * The most input tokens a request can be billed for. A token covers at least one byte of text,
 * so the request's text bytes bound it; each image counts IMAGE_TOKENS whatever its size; audio,
 * files and video have no bound short of the model's context window.
 */
export function inputTokenBound(json: unknown, context = 1_000_000): number {
  const encoder = new TextEncoder();
  let bytes = PROMPT_OVERHEAD_TOKENS;
  let unbounded = false;
  const walk = (value: unknown): void => {
    if (unbounded) return;
    if (typeof value === 'string') bytes += encoder.encode(value).byteLength;
    else if (Array.isArray(value)) value.forEach(walk);
    else if (value && typeof value === 'object') {
      const type = (value as { type?: unknown }).type;
      if (typeof type === 'string' && IMAGE_PARTS.has(type)) bytes += IMAGE_TOKENS;
      else if (typeof type === 'string' && UNBOUNDED_PARTS.has(type)) unbounded = true;
      else
        for (const [key, inner] of Object.entries(value)) {
          bytes += key.length;
          walk(inner);
        }
    }
  };
  walk(json);
  return unbounded ? context : Math.min(bytes, context);
}

/**
 * The most a text call can be charged: every input token billed as a cache write at twice the
 * input price (the dearest rate any listed provider has), and every choice using all its output.
 */
export function textMaximum(
  model: TextModel,
  inputTokens: number,
  outputTokens: number,
  choices = 1,
): number {
  const price = textPrice(model);
  return Math.round(inputTokens * price.input * 2 + choices * outputTokens * price.output);
}

/** How many output tokens `credit` pays for once the input is covered. */
export function affordableOutput(
  model: TextModel,
  inputTokens: number,
  credit: number,
  choices = 1,
): number {
  const spare = credit - textMaximum(model, inputTokens, 0, choices);
  return Math.max(0, Math.floor(spare / (choices * textPrice(model).output)));
}

/** The catalogue as the public API and the pages show it. */
export function publicCatalog(
  available: { openrouter: boolean; fal: boolean },
  stopped: (id: string) => boolean = () => false,
) {
  return CATALOG.map((m) => {
    const base = {
      id: m.id,
      name: m.name,
      vendor: m.vendor,
      kind: m.kind,
      summary: m.summary,
      available: available[m.upstream] && !stopped(m.id),
    };
    if (m.kind === 'text') {
      const price = textPrice(m);
      return {
        ...base,
        context: m.context ?? null,
        pricing: {
          unit: 'token' as const,
          input_per_million_usd: round6(price.input),
          output_per_million_usd: round6(price.output),
          cached_input_per_million_usd: round6(price.cached_input),
        },
      };
    }
    return {
      ...base,
      mode: m.mode,
      params: m.params,
      pricing: {
        unit: m.unit,
        variants: m.prices.map((p) => ({ variant: p.variant, usd: unitPrice(p.unit_cost) / 1e6 })),
      },
    };
  });
}

const round6 = (n: number) => Math.round(n * 1e6) / 1e6;
