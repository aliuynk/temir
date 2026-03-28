import { z } from 'zod';
import {
  CurrencyCodeSchema,
  IsoDateTimeSchema,
  MinorCurrencySchema,
  NonEmptyStringSchema,
  UrlSchema,
} from '../manifest';

// ─────────────────────────────────────────────────────────────────────────────
// Universal Model Adapter Protocol
//
// The UMA normalizes interaction with any AI model into a single event-driven
// interface. Adapters emit typed events; the orchestrator reacts to them
// uniformly regardless of the model's native protocol.
// ─────────────────────────────────────────────────────────────────────────────

/**
 * Adapter transport protocol. Determines how the platform communicates
 * with the underlying AI model.
 */
export const AdapterTypeSchema = z.enum([
  'http',           // Standard REST API (OpenAI, HF Inference, Stability, etc.)
  'streaming',      // SSE or streaming HTTP (LLM chat completions)
  'websocket',      // Bidirectional WebSocket (interactive/real-time models)
  'grpc',           // gRPC unary or streaming (model serving infra)
  'async_job',      // Submit + poll/webhook (video gen, batch processing)
  'file_exchange',  // S3 presigned URL based (large media in/out)
  'embedded',       // In-process model (ONNX, WASM)
  'custom',         // Escape hatch for proprietary protocols
]);
export type AdapterType = z.infer<typeof AdapterTypeSchema>;

/**
 * Model type taxonomy. Describes the primary modality transformation.
 */
export const ModelTypeSchema = z.enum([
  'text-to-text',
  'text-to-image',
  'text-to-video',
  'text-to-audio',
  'text-to-3d',
  'text-to-code',
  'image-to-text',
  'image-to-image',
  'audio-to-text',
  'video-to-text',
  'multimodal',
  'interactive',
  'structured',
  'generative',
]);
export type ModelType = z.infer<typeof ModelTypeSchema>;

/**
 * Interaction mode describes how the model communicates during invocation.
 */
export const ModelInteractionModeSchema = z.enum([
  'request_response',  // Single request, single response
  'streaming',         // Progressive output delivery
  'progressive',       // Visual content building up over time
  'bidirectional',     // Real-time back-and-forth
  'async',             // Submit now, result later
  'batch',             // Process multiple inputs
]);
export type ModelInteractionMode = z.infer<typeof ModelInteractionModeSchema>;

/**
 * Content type for adapter inputs and outputs.
 * Uses MIME types with Temir extensions for platform-specific content.
 */
export const ContentTypeSchema = z.string().regex(
  /^(text|image|audio|video|model|application)\//,
  'Must be a valid MIME type',
);
export type ContentType = z.infer<typeof ContentTypeSchema>;

// Well-known content types as constants for convenience
export const CONTENT_TYPES = {
  TEXT_PLAIN: 'text/plain',
  TEXT_MARKDOWN: 'text/markdown',
  TEXT_HTML: 'text/html',
  APPLICATION_JSON: 'application/json',
  IMAGE_PNG: 'image/png',
  IMAGE_SVG: 'image/svg+xml',
  IMAGE_WEBP: 'image/webp',
  AUDIO_WAV: 'audio/wav',
  AUDIO_MP3: 'audio/mp3',
  VIDEO_MP4: 'video/mp4',
  VIDEO_WEBM: 'video/webm',
  MODEL_GLTF: 'model/gltf+json',
  APPLICATION_PDF: 'application/pdf',
  TEMIR_INTERACTIVE: 'application/vnd.temir.interactive',
  TEMIR_COMPOSITE: 'application/vnd.temir.composite',
  TEMIR_CHART: 'application/vnd.temir.chart',
} as const;

// ─────────────────────────────────────────────────────────────────────────────
// Pricing Models
// ─────────────────────────────────────────────────────────────────────────────

export const AdapterPricingSchema = z.discriminatedUnion('type', [
  z.object({
    type: z.literal('per_request'),
    cost_minor: MinorCurrencySchema,
  }),
  z.object({
    type: z.literal('per_token'),
    input_cost_minor_per_1k: z.number().min(0),
    output_cost_minor_per_1k: z.number().min(0),
  }),
  z.object({
    type: z.literal('per_second'),
    cost_minor_per_second: z.number().min(0),
  }),
  z.object({
    type: z.literal('per_pixel'),
    cost_minor_per_megapixel: z.number().min(0),
  }),
  z.object({
    type: z.literal('per_minute'),
    cost_minor_per_minute: z.number().min(0),
  }),
  z.object({
    type: z.literal('custom'),
    estimator: NonEmptyStringSchema,
  }),
]);
export type AdapterPricing = z.infer<typeof AdapterPricingSchema>;

// ─────────────────────────────────────────────────────────────────────────────
// Model Capabilities
// ─────────────────────────────────────────────────────────────────────────────

/**
 * Declares what a model can do. Used by the orchestrator to make informed
 * decisions about which model to select and how to interact with it.
 */
export const ModelCapabilitiesSchema = z.object({
  /** Model identifier (e.g., "stable-diffusion-xl", "gpt-4o"). */
  model_id: NonEmptyStringSchema,

  /** Primary modality transformation. */
  model_type: ModelTypeSchema,

  /** Accepted input content types. */
  input_types: z.array(ContentTypeSchema).min(1),

  /** Produced output content types. */
  output_types: z.array(ContentTypeSchema).min(1),

  /** Supported interaction modes. */
  interaction_modes: z.array(ModelInteractionModeSchema).min(1),

  /** Maximum input size in bytes. */
  max_input_size: z.number().int().positive().optional(),

  /** Maximum output size in bytes. */
  max_output_size: z.number().int().positive().optional(),

  /** Estimated latency for a typical invocation (ms). */
  estimated_latency_ms: z.number().int().positive().optional(),

  /** Whether the invocation can be cancelled mid-flight. */
  supports_cancellation: z.boolean().default(false),

  /** Whether the model can stream partial output. */
  supports_streaming: z.boolean().default(false),

  /** Whether the model supports mid-invocation interaction. */
  supports_interaction: z.boolean().default(false),

  /** Whether the model reports progress percentage. */
  supports_progress: z.boolean().default(false),

  /** Pricing model for this adapter. */
  pricing: AdapterPricingSchema.optional(),
});
export type ModelCapabilities = z.infer<typeof ModelCapabilitiesSchema>;

// ─────────────────────────────────────────────────────────────────────────────
// Adapter Output
// ─────────────────────────────────────────────────────────────────────────────

/**
 * Output data location. Models can return data inline, via URL, or via S3.
 */
export const OutputDataSchema = z.discriminatedUnion('kind', [
  z.object({
    kind: z.literal('inline'),
    value: z.string(),
  }),
  z.object({
    kind: z.literal('url'),
    url: UrlSchema,
    expires_at: IsoDateTimeSchema.optional(),
  }),
  z.object({
    kind: z.literal('s3'),
    bucket: NonEmptyStringSchema,
    key: NonEmptyStringSchema,
  }),
  z.object({
    kind: z.literal('parts'),
    parts: z.array(z.lazy(() => AdapterOutputSchema)),
  }),
]);
export type OutputData = z.infer<typeof OutputDataSchema>;

/**
 * A single output produced by a model adapter.
 */
export const AdapterOutputSchema: z.ZodType<{
  content_type: string;
  data: z.infer<typeof OutputDataSchema>;
  metadata?: Record<string, unknown>;
}> = z.object({
  /** MIME content type of this output. */
  content_type: ContentTypeSchema,

  /** The output data (inline, URL, S3, or composite parts). */
  data: OutputDataSchema,

  /** Additional metadata about the output. */
  metadata: z.record(z.unknown()).optional(),
});
export type AdapterOutput = z.infer<typeof AdapterOutputSchema>;

// ─────────────────────────────────────────────────────────────────────────────
// Adapter Events
//
// All adapters emit a stream of these events. The orchestrator reacts to them
// uniformly regardless of the adapter type.
// ─────────────────────────────────────────────────────────────────────────────

export const AdapterStartedEventSchema = z.object({
  type: z.literal('started'),
  timestamp: IsoDateTimeSchema,
  model_id: NonEmptyStringSchema,
  adapter_id: NonEmptyStringSchema,
  estimated_duration_ms: z.number().int().positive().optional(),
  estimated_cost_minor: MinorCurrencySchema.optional(),
});
export type AdapterStartedEvent = z.infer<typeof AdapterStartedEventSchema>;

export const AdapterProgressEventSchema = z.object({
  type: z.literal('progress'),
  timestamp: IsoDateTimeSchema,
  percent: z.number().min(0).max(100),
  stage: NonEmptyStringSchema.optional(),
  preview: AdapterOutputSchema.optional(),
});
export type AdapterProgressEvent = z.infer<typeof AdapterProgressEventSchema>;

export const AdapterChunkEventSchema = z.object({
  type: z.literal('chunk'),
  timestamp: IsoDateTimeSchema,
  data: z.unknown(),
  content_type: ContentTypeSchema,
  sequence: z.number().int().min(0),
  is_final: z.boolean().default(false),
});
export type AdapterChunkEvent = z.infer<typeof AdapterChunkEventSchema>;

export const AdapterInteractionNeededEventSchema = z.object({
  type: z.literal('interaction_needed'),
  timestamp: IsoDateTimeSchema,
  request: z.record(z.unknown()),
  timeout_ms: z.number().int().positive(),
});
export type AdapterInteractionNeededEvent = z.infer<typeof AdapterInteractionNeededEventSchema>;

export const AdapterCostTickEventSchema = z.object({
  type: z.literal('cost_tick'),
  timestamp: IsoDateTimeSchema,
  cumulative_minor: MinorCurrencySchema,
  delta_minor: MinorCurrencySchema,
  breakdown: z.array(z.object({
    resource: NonEmptyStringSchema,
    quantity: z.number().min(0),
    unit_cost_minor: z.number().min(0),
    total_minor: MinorCurrencySchema,
  })).optional(),
});
export type AdapterCostTickEvent = z.infer<typeof AdapterCostTickEventSchema>;

export const AdapterCompletedEventSchema = z.object({
  type: z.literal('completed'),
  timestamp: IsoDateTimeSchema,
  output: AdapterOutputSchema,
  duration_ms: z.number().int().min(0),
  total_cost_minor: MinorCurrencySchema,
  receipt_data: z.record(z.unknown()).optional(),
});
export type AdapterCompletedEvent = z.infer<typeof AdapterCompletedEventSchema>;

export const AdapterFailedEventSchema = z.object({
  type: z.literal('failed'),
  timestamp: IsoDateTimeSchema,
  error: z.object({
    code: NonEmptyStringSchema,
    message: z.string(),
    details: z.record(z.unknown()).optional(),
  }),
  partial_output: AdapterOutputSchema.optional(),
  cost_minor: MinorCurrencySchema.default(0),
  retryable: z.boolean().default(false),
});
export type AdapterFailedEvent = z.infer<typeof AdapterFailedEventSchema>;

/**
 * Union of all adapter events.
 */
export const AdapterEventSchema = z.discriminatedUnion('type', [
  AdapterStartedEventSchema,
  AdapterProgressEventSchema,
  AdapterChunkEventSchema,
  AdapterInteractionNeededEventSchema,
  AdapterCostTickEventSchema,
  AdapterCompletedEventSchema,
  AdapterFailedEventSchema,
]);
export type AdapterEvent = z.infer<typeof AdapterEventSchema>;

// ─────────────────────────────────────────────────────────────────────────────
// Adapter Configuration (Manifest Extension)
// ─────────────────────────────────────────────────────────────────────────────

/**
 * Authentication configuration for the adapter.
 */
export const AdapterAuthSchema = z.discriminatedUnion('type', [
  z.object({
    type: z.literal('api_key'),
    header: z.string().default('Authorization'),
    prefix: z.string().default('Bearer'),
    env_var: NonEmptyStringSchema.optional(),
  }),
  z.object({
    type: z.literal('oauth2'),
    token_url: UrlSchema,
    client_id_env: NonEmptyStringSchema,
    client_secret_env: NonEmptyStringSchema,
    scopes: z.array(z.string()).default([]),
  }),
  z.object({
    type: z.literal('hmac'),
    secret_env: NonEmptyStringSchema,
    algorithm: z.enum(['sha256', 'sha512']).default('sha256'),
    header: z.string().default('X-Signature'),
  }),
  z.object({
    type: z.literal('none'),
  }),
]);
export type AdapterAuth = z.infer<typeof AdapterAuthSchema>;

/**
 * Retry policy for adapter invocations.
 */
export const AdapterRetryPolicySchema = z.object({
  max_retries: z.number().int().min(0).max(5).default(2),
  backoff_ms: z.number().int().min(100).max(60000).default(1000),
  backoff_multiplier: z.number().min(1).max(5).default(2),
  retryable_status_codes: z.array(z.number().int()).default([429, 500, 502, 503, 504]),
});
export type AdapterRetryPolicy = z.infer<typeof AdapterRetryPolicySchema>;

/**
 * Adapter configuration. Defines how the platform connects to and
 * communicates with a specific AI model.
 */
export const ModelAdapterConfigSchema = z.object({
  /** Transport protocol. */
  type: AdapterTypeSchema,

  /** Model endpoint URL (for http, streaming, websocket, grpc). */
  endpoint: UrlSchema.optional(),

  /** Provider identifier (e.g., "openai", "huggingface", "stability"). */
  provider: NonEmptyStringSchema.optional(),

  /** Provider-specific model ID (e.g., "gpt-4o", "stable-diffusion-xl"). */
  model_id: NonEmptyStringSchema.optional(),

  /**
   * Auto-configure adapter from provider model card/metadata.
   * When true, the platform discovers capabilities and generates
   * the full adapter configuration automatically.
   */
  auto_config: z.boolean().default(false),

  /** Authentication configuration. */
  auth: AdapterAuthSchema.optional(),

  /**
   * Input mapping: JSONPath expressions that transform Temir's normalized
   * input format into the model's expected request format.
   */
  input_mapping: z.record(z.string()).optional(),

  /**
   * Output mapping: JSONPath expressions that extract model output into
   * Temir's normalized output format.
   */
  output_mapping: z.record(z.string()).optional(),

  /** Request timeout in milliseconds. */
  timeout_ms: z.number().int().min(1000).max(3600000).default(30000),

  /** Retry policy for transient failures. */
  retry_policy: AdapterRetryPolicySchema.optional(),

  /** Polling interval for async_job adapter type (ms). */
  poll_interval_ms: z.number().int().min(500).max(60000).optional(),

  /** Webhook callback URL for async_job adapter type. */
  callback_url: UrlSchema.optional(),

  /** Custom headers to include in requests. */
  headers: z.record(z.string()).optional(),
});
export type ModelAdapterConfig = z.infer<typeof ModelAdapterConfigSchema>;

// ─────────────────────────────────────────────────────────────────────────────
// Receipt Fragment
//
// Each adapter invocation produces a receipt fragment that feeds into
// the receipt chain for the parent run.
// ─────────────────────────────────────────────────────────────────────────────

export const ReceiptFragmentSchema = z.object({
  /** Unique invocation ID. */
  invocation_id: NonEmptyStringSchema,

  /** Model that was invoked. */
  model_id: NonEmptyStringSchema,

  /** Helper that owns the model (for royalty attribution). */
  helper_id: NonEmptyStringSchema.optional(),

  /** Builder who published the model/helper. */
  builder_id: NonEmptyStringSchema.optional(),

  /** Invocation start time. */
  started_at: IsoDateTimeSchema,

  /** Invocation end time. */
  completed_at: IsoDateTimeSchema,

  /** Duration in milliseconds. */
  duration_ms: z.number().int().min(0),

  /** Total cost in minor units. */
  cost_minor: MinorCurrencySchema,

  /** Currency. */
  currency: CurrencyCodeSchema.default('USD'),

  /** SHA-256 hash of the input payload. */
  input_hash: NonEmptyStringSchema,

  /** SHA-256 hash of the output payload. */
  output_hash: NonEmptyStringSchema,

  /** Detailed cost line items. */
  line_items: z.array(z.object({
    resource: NonEmptyStringSchema,
    quantity: z.number().min(0),
    unit_label: NonEmptyStringSchema,
    unit_cost_minor: z.number().min(0),
    total_minor: MinorCurrencySchema,
  })).default([]),

  /** Adapter type used. */
  adapter_type: AdapterTypeSchema,
});
export type ReceiptFragment = z.infer<typeof ReceiptFragmentSchema>;
