Status: Active
Owner: Platform / Architecture
Created: March 2026
Last Updated: March 2026

# Universal Model Adapter Protocol

The Universal Model Adapter (UMA) is the abstraction layer that allows Temir AI to interact with **any** AI model, regardless of its interface, protocol, or modality. It normalizes the diversity of AI models into a single event-driven interface that the orchestrator can reason about uniformly.

---

## 1) The Problem

AI models expose wildly different interfaces:

- **OpenAI**: REST API, streaming via SSE, function calling
- **Hugging Face Inference**: REST API, varying response formats per model type
- **Stable Diffusion (local)**: Python API, returns PIL images
- **Replicate**: REST API with async polling for results
- **Real-time voice models**: WebSocket bidirectional streaming
- **Custom enterprise models**: gRPC, SOAP, proprietary protocols

An orchestrator that can only talk HTTP request/response is limited to a fraction of the AI universe. Temir needs a protocol that works with all of them.

## 2) Design Principles

1. **Event-driven.** All adapters emit a stream of typed events. The orchestrator never blocks waiting for a final result — it reacts to events as they arrive.
2. **Protocol-agnostic.** The adapter interface is the same whether the underlying model uses HTTP, WebSocket, gRPC, or carrier pigeon.
3. **Cost-aware.** Every adapter emits cost events so the orchestrator can track spend in real-time and enforce budgets.
4. **Cancelable.** Any invocation can be canceled mid-flight. The adapter handles graceful shutdown of the underlying connection.
5. **Receipt-producing.** Every adapter invocation produces the data needed to generate a signed receipt.
6. **Capability-declared.** Adapters declare what they can do (streaming, interactive, progressive) so the orchestrator can make informed decisions.

## 3) Adapter Interface

### TypeScript Definition

```typescript
interface ModelAdapter {
  readonly adapterId: string;
  readonly adapterType: AdapterType;

  getCapabilities(): ModelCapabilities;

  invoke(
    input: AdapterInput,
    options: InvocationOptions,
  ): AsyncGenerator<AdapterEvent>;

  sendInteraction?(response: InteractionPayload): void;

  cancel(): Promise<void>;
}

type AdapterType =
  | 'http'           // Standard REST API
  | 'streaming'      // SSE or streaming HTTP
  | 'websocket'      // Bidirectional WebSocket
  | 'grpc'           // gRPC (unary or streaming)
  | 'async_job'      // Submit + poll/webhook
  | 'file_exchange'  // S3 presigned URL based
  | 'embedded'       // In-process model (ONNX, WASM)
  | 'custom';        // Escape hatch for proprietary protocols
```

### Adapter Events

```typescript
type AdapterEvent =
  | AdapterStarted
  | AdapterProgress
  | AdapterChunk
  | AdapterInteractionNeeded
  | AdapterCostTick
  | AdapterCompleted
  | AdapterFailed;

interface AdapterStarted {
  type: 'started';
  timestamp: string;            // ISO 8601
  modelId: string;
  adapterId: string;
  estimatedDurationMs?: number;
  estimatedCostMinor?: number;
}

interface AdapterProgress {
  type: 'progress';
  timestamp: string;
  percent: number;              // 0-100
  stage?: string;               // e.g., "encoding", "generating", "post-processing"
  preview?: AdapterOutput;      // Optional low-res preview of current state
}

interface AdapterChunk {
  type: 'chunk';
  timestamp: string;
  data: unknown;                // Chunk content (text token, image tile, audio frame)
  contentType: ContentType;     // MIME-like type classification
  sequence: number;             // Ordering for assembly
  isFinal: boolean;             // Last chunk in this stream
}

interface AdapterInteractionNeeded {
  type: 'interaction_needed';
  timestamp: string;
  request: InteractionRequest;  // Reuses Layer 1 interaction model
  timeoutMs: number;
}

interface AdapterCostTick {
  type: 'cost_tick';
  timestamp: string;
  cumulativeMinor: number;      // Total cost so far
  deltaMinor: number;           // Cost since last tick
  breakdown?: CostBreakdown;    // Optional per-resource breakdown
}

interface AdapterCompleted {
  type: 'completed';
  timestamp: string;
  output: AdapterOutput;
  receiptData: ReceiptFragment; // Data needed for receipt generation
  durationMs: number;
  totalCostMinor: number;
}

interface AdapterFailed {
  type: 'failed';
  timestamp: string;
  error: AdapterError;
  partialOutput?: AdapterOutput;
  costMinor: number;            // Cost incurred before failure
  retryable: boolean;
}
```

### Adapter Output

```typescript
interface AdapterOutput {
  contentType: ContentType;
  data: OutputData;
  metadata?: Record<string, unknown>;
}

type ContentType =
  | 'text/plain'
  | 'text/markdown'
  | 'text/html'
  | 'application/json'
  | 'image/png'
  | 'image/svg+xml'
  | 'image/webp'
  | 'audio/wav'
  | 'audio/mp3'
  | 'video/mp4'
  | 'video/webm'
  | 'model/gltf+json'          // 3D models
  | 'application/pdf'
  | 'application/vnd.temir.interactive'  // Interactive content
  | 'application/vnd.temir.composite';   // Multi-part output

type OutputData =
  | { kind: 'inline'; value: string | Buffer }
  | { kind: 'url'; url: string; expiresAt?: string }
  | { kind: 's3'; bucket: string; key: string }
  | { kind: 'parts'; parts: AdapterOutput[] };  // Composite output
```

### Model Capabilities

```typescript
interface ModelCapabilities {
  modelId: string;
  modelType: ModelType;
  inputTypes: ContentType[];
  outputTypes: ContentType[];
  interactionModes: InteractionMode[];
  maxInputSize?: number;        // Bytes
  maxOutputSize?: number;       // Bytes
  estimatedLatencyMs?: number;
  supportsCancellation: boolean;
  supportsStreaming: boolean;
  supportsInteraction: boolean;
  supportsProgressReporting: boolean;
  pricingModel: PricingModel;
}

type ModelType =
  | 'text-to-text'
  | 'text-to-image'
  | 'text-to-video'
  | 'text-to-audio'
  | 'text-to-3d'
  | 'text-to-code'
  | 'image-to-text'
  | 'image-to-image'
  | 'audio-to-text'
  | 'video-to-text'
  | 'multimodal'
  | 'interactive'
  | 'structured'
  | 'generative';

type InteractionMode =
  | 'request_response'  // Single request, single response
  | 'streaming'         // Progressive output delivery
  | 'progressive'       // Visual content building up over time
  | 'bidirectional'     // Real-time back-and-forth
  | 'async'             // Submit now, result later
  | 'batch';            // Process multiple inputs

type PricingModel =
  | { type: 'per_request'; costMinor: number }
  | { type: 'per_token'; inputCostMinor: number; outputCostMinor: number }
  | { type: 'per_second'; costMinorPerSecond: number }
  | { type: 'per_pixel'; costMinorPerMegapixel: number }
  | { type: 'per_minute'; costMinorPerMinute: number }  // Audio/video
  | { type: 'custom'; estimator: string };               // Custom cost function
```

## 4) Built-in Adapter Types

### HTTP Adapter

The most common adapter. Handles REST API models with JSON input/output.

```
┌─────────────┐     HTTP POST      ┌──────────────┐
│  Temir AI   │ ──────────────────► │  Model API   │
│  Orchestrator│                    │  (OpenAI,    │
│             │ ◄────────────────── │   HF, etc.)  │
└─────────────┘     JSON Response   └──────────────┘
```

**Events emitted:** `started` → `completed` (or `failed`)

Supports polling for async APIs: `started` → `progress(%)` → `completed`

### Streaming Adapter

For models that stream their output (LLMs, real-time generators).

```
┌─────────────┐     HTTP POST      ┌──────────────┐
│  Temir AI   │ ──────────────────► │  Model API   │
│  Orchestrator│                    │  (SSE stream) │
│             │ ◄──── SSE ──────── │              │
│             │ ◄──── SSE ──────── │              │
│             │ ◄──── SSE ──────── │              │
└─────────────┘     [done]          └──────────────┘
```

**Events emitted:** `started` → `chunk` → `chunk` → ... → `completed`

### WebSocket Adapter

For bidirectional, real-time models.

```
┌─────────────┐     WS connect     ┌──────────────┐
│  Temir AI   │ ◄─────────────────► │  Model       │
│  Orchestrator│   bidirectional    │  (interactive │
│             │   messages          │   agent)      │
└─────────────┘                     └──────────────┘
```

**Events emitted:** `started` → `chunk`/`interaction_needed` → ... → `completed`

### Async Job Adapter

For long-running tasks (video generation, model training, batch processing).

```
┌─────────────┐     POST (submit)   ┌──────────────┐
│  Temir AI   │ ──────────────────► │  Model API   │
│  Orchestrator│                    │              │
│             │ ◄── 202 + job_id ── │              │
│             │                     │              │
│  (polling)  │ ── GET /job/123 ──► │              │
│             │ ◄── { status } ──── │              │
│             │                     │              │
│             │ ── GET /job/123 ──► │              │
│             │ ◄── { result } ──── │              │
└─────────────┘                     └──────────────┘
```

**Events emitted:** `started` → `progress(%)` → ... → `completed`

Alternative: webhook callback instead of polling.

### File Exchange Adapter

For models with large inputs/outputs (datasets, high-res media).

```
┌─────────────┐                                    ┌──────────────┐
│  Temir AI   │ ── Upload input to S3 ──►         │              │
│  Orchestrator│                                   │  Model       │
│             │ ── POST { input_url } ──────────► │              │
│             │                                    │              │
│             │ ◄── { output_url } ──────────────  │              │
│             │ ── Download output from S3 ◄──     │              │
└─────────────┘                                    └──────────────┘
```

**Events emitted:** `started` → `progress` → `completed` (with S3 output reference)

## 5) Adapter Registration

Models are registered on the platform with their adapter configuration:

### Manifest Extension

```json
{
  "schema": "temir.manifest.v1",
  "name": "stable-diffusion-xl",
  "model_type": "text-to-image",
  "adapter": {
    "type": "http",
    "endpoint": "https://api.stability.ai/v1/generation/stable-diffusion-xl-1024-v1-0/text-to-image",
    "auth": {
      "type": "api_key",
      "header": "Authorization",
      "prefix": "Bearer"
    },
    "input_mapping": {
      "prompt": "$.text_prompts[0].text",
      "negative_prompt": "$.text_prompts[0].text",
      "width": "$.width",
      "height": "$.height"
    },
    "output_mapping": {
      "image": "$.artifacts[0].base64"
    },
    "timeout_ms": 30000,
    "retry_policy": {
      "max_retries": 2,
      "backoff_ms": 1000
    }
  },
  "capabilities": {
    "input_types": ["text/plain"],
    "output_types": ["image/png", "image/webp"],
    "interaction_modes": ["request_response"],
    "supports_cancellation": false,
    "supports_streaming": false,
    "max_output_size": 10485760
  },
  "pricing": {
    "model": "per_request",
    "amount_minor": 50
  }
}
```

### Hugging Face Auto-Adapter

For Hugging Face models, Temir can auto-generate adapter configurations:

```json
{
  "schema": "temir.manifest.v1",
  "name": "meta-llama/Llama-2-70b-chat",
  "model_type": "text-to-text",
  "adapter": {
    "type": "streaming",
    "provider": "huggingface",
    "model_id": "meta-llama/Llama-2-70b-chat",
    "api": "inference",
    "auto_config": true
  }
}
```

The `auto_config: true` flag tells the platform to discover the model's capabilities and generate the full adapter configuration from the Hugging Face model card.

## 6) Cost Tracking

Every adapter tracks cost at the finest granularity available:

### Cost Accumulation

```typescript
interface CostTracker {
  startCost(estimatedMinor: number): void;

  tick(deltaMinor: number, resource?: string): void;

  finalize(): CostSummary;
}

interface CostSummary {
  totalMinor: number;
  breakdown: CostLineItem[];
  currency: 'USD';
  durationMs: number;
}

interface CostLineItem {
  resource: string;        // e.g., "compute", "tokens_input", "tokens_output", "storage"
  quantity: number;
  unitCostMinor: number;
  totalMinor: number;
}
```

### Token-Based Cost Tracking (LLMs)

```
cost_tick: { cumulative: 2, delta: 2, breakdown: { tokens_input: 150 } }
cost_tick: { cumulative: 5, delta: 3, breakdown: { tokens_output: 200 } }
cost_tick: { cumulative: 8, delta: 3, breakdown: { tokens_output: 400 } }
...
completed: { totalCostMinor: 15, breakdown: [
  { resource: "tokens_input", quantity: 150, unitCostMinor: 0.015, totalMinor: 2 },
  { resource: "tokens_output", quantity: 800, unitCostMinor: 0.015, totalMinor: 13 }
]}
```

### Time-Based Cost Tracking (Compute)

```
cost_tick: { cumulative: 10, delta: 10, breakdown: { compute_seconds: 10 } }
cost_tick: { cumulative: 20, delta: 10, breakdown: { compute_seconds: 20 } }
...
completed: { totalCostMinor: 50, breakdown: [
  { resource: "compute_seconds", quantity: 50, unitCostMinor: 1, totalMinor: 50 }
]}
```

## 7) Integration with Existing Architecture

### Where UMA Fits

```
User → Temir AI → Agent Protocol (Layer 2) → Universal Model Adapter → AI Model
                                                      │
                                                      ├── Run Token (scoped from parent)
                                                      ├── Budget enforcement
                                                      ├── Cost tracking → Live Receipt Stream
                                                      └── Receipt fragment → Receipt Chain
```

### Temporal Workflow Integration

Each adapter invocation runs as a Temporal activity with heartbeats:

```typescript
async function invokeModelActivity(
  input: ModelInvocationInput,
): Promise<ModelInvocationResult> {
  const adapter = adapterRegistry.get(input.adapterType);
  const tracker = new CostTracker(input.budgetCeilingMinor);

  for await (const event of adapter.invoke(input.modelInput, input.options)) {
    Context.current().heartbeat({ event });

    if (event.type === 'cost_tick' && tracker.wouldExceedBudget(event.cumulativeMinor)) {
      await adapter.cancel();
      throw ApplicationFailure.nonRetryable('Budget exceeded during model invocation');
    }

    await emitAdapterEvent(input.runId, event);
  }

  return tracker.finalize();
}
```

### Manifest Schema Extension

The existing `ManifestSchema` in `packages/protocol/src/manifest/index.ts` is extended with:

```typescript
const ModelAdapterSchema = z.object({
  type: z.enum(['http', 'streaming', 'websocket', 'grpc', 'async_job', 'file_exchange', 'embedded', 'custom']),
  endpoint: z.string().url().optional(),
  provider: z.string().optional(),
  model_id: z.string().optional(),
  auto_config: z.boolean().optional(),
  auth: AdapterAuthSchema.optional(),
  input_mapping: z.record(z.string()).optional(),
  output_mapping: z.record(z.string()).optional(),
  timeout_ms: z.number().int().positive().optional(),
  retry_policy: RetryPolicySchema.optional(),
});

const ModelCapabilitiesSchema = z.object({
  input_types: z.array(z.string()),
  output_types: z.array(z.string()),
  interaction_modes: z.array(z.enum([
    'request_response', 'streaming', 'progressive',
    'bidirectional', 'async', 'batch',
  ])),
  supports_cancellation: z.boolean(),
  supports_streaming: z.boolean(),
  supports_interaction: z.boolean().optional(),
  supports_progress_reporting: z.boolean().optional(),
  max_input_size: z.number().optional(),
  max_output_size: z.number().optional(),
  estimated_latency_ms: z.number().optional(),
});
```

## 8) Implementation Sequence

| Phase | Milestone | Dependency |
| --- | --- | --- |
| **Phase 2a** | Adapter interface + registry + cost tracker | Agent Protocol (Layer 2) foundations |
| **Phase 2b** | HTTP adapter (covers 80% of models) | Phase 2a |
| **Phase 2c** | Streaming adapter (LLMs, progressive gen) | Phase 2a |
| **Phase 2d** | Async job adapter (video gen, batch) | Phase 2a |
| **Phase 2e** | Hugging Face auto-adapter | Phase 2b |
| **Phase 2f** | WebSocket adapter (interactive models) | Phase 2a, Interaction Streams (Layer 1) |
| **Phase 2g** | File exchange adapter (large media) | Phase 2a |
| **Phase 2h** | Manifest schema extension + catalog updates | Phase 2a |

## 9) Implementation Checklist

- [ ] Define `ModelAdapter` interface in `packages/protocol/src/adapter/index.ts`
- [ ] Define `AdapterEvent` types
- [ ] Define `ModelCapabilities` schema
- [ ] Define `CostTracker` utility
- [ ] Implement adapter registry (`packages/sdk-python/temir/adapters/registry.py`)
- [ ] Implement HTTP adapter
- [ ] Implement Streaming adapter
- [ ] Implement Async Job adapter
- [ ] Implement WebSocket adapter
- [ ] Implement File Exchange adapter
- [ ] Implement Hugging Face auto-adapter
- [ ] Extend manifest schema with `adapter` and `capabilities` fields
- [ ] Extend catalog API with model type filtering
- [ ] Add adapter invocation activity to Temporal worker
- [ ] Integrate cost tracking with Live Receipt Stream
- [ ] Add adapter health checks and circuit breakers

## Related Documents

- [Temir AI Vision](./temir-ai-vision.md) — Strategic context
- [Agent Protocol (Layer 2)](./agent-protocol.md) — Delegation framework
- [Interaction Streams (Layer 1)](./interaction-streams.md) — Mid-run interaction
- [Render Engine](./render-engine.md) — Output presentation
- [Live Receipt Stream](./live-receipt-stream.md) — Real-time cost tracking

## Changelog

- March 2026: Initial protocol specification.
