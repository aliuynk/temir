Status: Active
Owner: Platform / Data Contracts
Last Updated: March 2026

# Data Contracts

> Source of truth lives in **two packages**: `packages/schemas/src/index.ts` (core manifest, receipt, run token, ledger schemas) and `packages/protocol/src/` (agent evolution, adapter, and cost schemas). Both are expressed in Zod and shared across API services, Temporal workers, the builder console, and SDKs. This document paraphrases the critical fields so product, design, and engineering stay aligned.

## Helper Manifest — `temir.manifest.v1`

Describes what a helper is allowed to do, the surfaces it runs on, and how it should be presented and monetized.

| Field                              | Description                                                                                                                                                                                      |
| ---------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `name`                             | Stable helper slug (`[a-z0-9-]`, 2–64 chars).                                                                                                                                                    |
| `version`                          | Semantic helper version.                                                                                                                                                                         |
| `description` / `long_description` | Short card copy (≤2 k chars) and optional expanded doc (≤10 k chars).                                                                                                                            |
| `surfaces`                         | One or more of `slack`, `notion`, `hosted`, `embed`, `api`. Drives install options.                                                                                                              |
| `inputs[]`                         | Discriminated union (`string`, `enum`, `number`, `boolean`, `file`, `json`). Each input captures label, helper text, validation (regex/length/range), and file constraints (MIME, max size).     |
| `outputs[]`                        | Structured outputs (string/number/boolean/file/json) rendered in receipts and hosted-app results.                                                                                                |
| `permissions`                      | Explicit scopes per connector (Slack scopes, Notion capabilities, network domain allow-list, custom connector scopes, required secrets). At least one block is mandatory when permissions exist. |
| `pricing`                          | One of `per_run`, `credit_bucket`, `hybrid` with minor-unit amounts and optional platform take % (default 20%).                                                                                  |
| `resale`                           | Allows/blocks white-label resale; optional minimum resale price in minor units.                                                                                                                  |
| `dependencies[]`                   | Parts/helpers consumed with required flag and royalty split pct (must sum ≤100 across manifest).                                                                                                 |
| `guardrails`                       | Budget caps, declared data classes, dry-run support flag.                                                                                                                                        |
| `host_requirements`                | Required host trust level (`L1` signed receipts → `L3` platform-hosted) plus region/runtime hints and optional host `profile` (e.g., `container_small`, `container_medium`).                     |
| `receipt.redact[]`                 | List of manifest paths to omit from receipts.                                                                                                                                                    |

## Receipt — `temir.receipt.v1`

Immutable, signed evidence for every run.

| Field                       | Description                                                                                                |
| --------------------------- | ---------------------------------------------------------------------------------------------------------- |
| `run_id`                    | Primary identifier; matches ledger/run records.                                                            |
| `helper`                    | `{ id, version }` of manifest executed.                                                                    |
| `tenant_id` / `surface`     | Who ran it and where (Slack, hosted, embed, API, Notion).                                                  |
| `timestamps.start/end`      | ISO-8601 with offsets; used for SLOs and audits.                                                           |
| `inputs`                    | Map of input names → primitives or `{ hash, presigned_url }` for files; redacted fields replaced upstream. |
| `steps[]`                   | Ordered summaries (name, system, execution id, duration, workflow URL, metadata).                          |
| `result`                    | Discriminated union: success (`status=ok`, `outputs{}`) or failure (`status=error`, code/message).         |
| `costs`                     | `run_minor`, `tool_minor`, `platform_take_minor`, `refunds_minor`, `currency`, optional `model_tokens`.    |
| `royalties[]`               | Per-publisher split (publisher id, account id, artifact, amount).                                          |
| `privacy.redacted_fields[]` | Concrete manifest paths removed before storage/display.                                                    |
| `host`                      | Host id/runtime/region + optional attestation evidence.                                                    |
| `signature`                 | `alg` (`EdDSA`/`ES256`), `kid`, compact JWS. Always verified before storage.                               |

## Run Token Claims

JWT issued by the control plane per run; enforced by hosts and Tool Proxies.

| Field                                                        | Description                                                             |
| ------------------------------------------------------------ | ----------------------------------------------------------------------- |
| `iss` / `aud`                                                | Issuer (control plane) and audiences (hosts, proxies).                  |
| `sub`                                                        | Run identifier (matches `run_id`).                                      |
| `helper_id`, `version`, `install_id`, `tenant_id`, `surface` | Execution context.                                                      |
| `allow_connectors[]` / `allow_domains[]`                     | Positive list for connectors and outbound domains; enforced by proxies. |
| `data_classes[]`                                             | Declared sensitivity classes (e.g., `financial`, `pii_read`).           |
| `max_budget_minor`, `currency`                               | Hard spend cap for the run.                                             |
| `max_duration_ms`, `max_model_tokens`                        | Execution and model limits.                                             |
| `rate_limit_strategy`                                        | `reject` (default) or `queue` when throttle hit.                        |
| `sandbox`                                                    | `true` for dry-run mode (outputs suppressed, no ledger booking).        |
| `user_context`                                               | Optional `{ id, role, locale }` for auditing.                           |
| `iat`, `exp`, `jti`                                          | Standard JWT claims; `exp` typically ≤60 s after issue.                 |

Signing and distribution:

- Run Tokens are signed by the control plane using EdDSA (Ed25519) with a short TTL (typically ≤60 s).
- Public verification keys are exposed via an internal JWKS endpoint; hosts and Tool Proxies validate `alg`, `kid`, `iss`, `aud=hosts|proxies`, and `sub=run_id` before trusting claims.

## Actors & Connector Grants (Per‑User OAuth2)

Some connectors (GA4, Gmail, etc.) must be connected by each end user. We standardize this as:

- `actor_id` — a stable cross-surface identity string (Console/Slack/Hosted) stored in `RunTokenClaims.user_context.id`.
- `connector_grant` — a per-actor OAuth2 authorization stored server-side (tokens in Vault/secret store), resolved at runtime by Tool Proxies using `(tenant_id, connector, actor_id)`.

The detailed design lives in:

- `docs/connectors-and-grants.md`
- `docs/oauth2-surface-flows.md`

Contract direction:

- Control plane exposes connect-session + callback endpoints per connector.
- Discovery endpoints (properties, metadata, validation) are surface-authenticated but all resolve to the same `(tenant_id, actor_id)` grant lookup.

## Ledger Entries

Double-entry accounting record for every charge, refund, and payout allocation.

| Field                         | Description                                                                                                                                        |
| ----------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------- |
| `entry_id`                    | Unique identifier per ledger row.                                                                                                                  |
| `run_id`                      | Optional back-reference tying money movement to a run.                                                                                             |
| `account_id` / `account_type` | Logical account (`platform_revenue`, `publisher:helper`, etc.) and GAAP category (`asset`, `liability`, `revenue`, `expense`, `equity`, `contra`). |
| `direction`                   | `debit` or `credit`. Enforced via schema-level balance check.                                                                                      |
| `minor`, `currency`           | Amount in minor units (cents).                                                                                                                     |
| `ts`                          | ISO timestamp.                                                                                                                                     |
| `description`                 | Human-readable reason (e.g., `run charge`, `refund`, `platform take`).                                                                             |
| `idempotency_key`             | Ensures replay-safe inserts for retries.                                                                                                           |
| `metadata`                    | Structured extras (Stripe ids, payout ids, etc.).                                                                                                  |

Use `LedgerPostingSchema` when inserting multiple entries at once—it refuses to validate unless debits and credits net to zero.

## Install Pricing — `install_pricing`

Per-install pricing configuration that controls how a helper is sold and billed on a specific tenant/surface.

Source: `InstallPricingSchema` in `@temir/schemas`. Stored as `app_control.installs.install_pricing` with usage counters `trial_runs_used` and `trial_credits_used_minor`.

| Field                       | Description                                                                              |
| --------------------------- | ---------------------------------------------------------------------------------------- |
| `mode`                      | One of `free`, `trial`, `paid` (default `paid`).                                         |
| `paid_price_minor`          | Optional per-install paid price override (minor units). Must be ≥ enforced floor if set. |
| `currency`                  | ISO 3-letter code; currently expected to be `USD` across manifest, install, and run.     |
| `trial.runs_limit`          | Optional max count of free trial runs for this install.                                  |
| `trial.credits_limit_minor` | Optional max sum of list-price credits (minor units) granted for trials.                 |
| `trial.until`               | Optional ISO timestamp; trials apply only while `now <= until`.                          |

Runtime accounting:

- `trial_runs_used` — number of trial runs already consumed for this install.
- `trial_credits_used_minor` — sum of list-price minor units consumed under trial.

These counters are updated transactionally with run creation to prevent double-spending of trial capacity.

---

## Contracts & Types

All public data contracts are implemented in TypeScript using Zod across two packages:
- `packages/schemas/src/index.ts` — core manifest, receipt, run token, ledger, install pricing schemas
- `packages/protocol/src/` — agent evolution (manifest extensions, interaction/delegation/memory), adapter, and cost event schemas

These sources of truth are consumed by:

- **API (NestJS)** — DTOs and validation logic import `@temir/schemas` directly for manifests,
  run tokens, receipts, ledger postings, and install pricing.
- **Temporal worker** — Workflow payloads and activities use the same Zod schemas to
  ensure run orchestration semantics stay aligned with API contracts.
- **Host Agent (Go)** — Currently defines its own Run Token and request/response
  structs in `apps/host-agent`. The long‑term direction is to generate these types
  from the Zod schemas so host execution and receipt signing remain strictly
  contract-compatible with the control plane.
- **SDKs and clients** — `@temir/sdk-js`, `@temir/api-client`, and the embed widget use the
  Zod schemas (or generated types) to validate responses at runtime and provide strong
  typing at compile time.

Versioning rules:

- Where applicable, top-level JSON contracts carry a `schema` discriminator (e.g.
  `temir.manifest.v1`, `temir.receipt.v1`). Backwards-compatible changes extend the same
  version; breaking changes require a new version constant (e.g. `temir.receipt.v2`)
  and migration code.
- All services must treat the schema field as authoritative when present and gracefully
  reject or down-level unknown versions rather than making assumptions.

This approach keeps the platform’s contracts explicit, testable, and consistent across
backend services, hosts, and client SDKs.

---

## Agent Evolution Schemas

> Added February 2026. See `docs/agent-interaction-protocol.md` for the architectural decision record.

The agent evolution introduces three new schema families, all backward-compatible with existing manifests. Helpers without these fields continue to work exactly as before.

### Interaction Points — `manifest.interactions[]`

Declarative mid-run interaction contracts. Each interaction point defines a moment where the run can pause and request external input.

| Field | Description |
| --- | --- |
| `name` | Stable identifier (slug, unique within manifest). |
| `trigger` | When the interaction fires: `always`, `conditional`, `on_ambiguity`, `on_error`, `on_threshold`. |
| `inputs[]` | Requested inputs — same type vocabulary as manifest inputs (string, enum, boolean, json, file). |
| `timeout_seconds` | Max wait time (5–86400s, default 300s). |
| `timeout_action` | Fallback: `use_defaults`, `skip`, `fail`, `auto_approve`. |
| `responder` | Who can respond: `human`, `agent`, `any`. |
| `priority` | UI urgency hint: `low`, `normal`, `high`, `critical`. |
| `requires_approval` | If true, response gets approval-level audit guarantees. |

Runtime types: `InteractionRequest` and `InteractionResponse` in `packages/protocol/src/agent/index.ts`.

### Agent Capabilities — `manifest.agent`

Controls agentic behavior: delegation, sub-agent invocation, communication protocols.

| Field | Description |
| --- | --- |
| `agentic` | Whether this helper operates as an agent (iterative execution). |
| `delegation.enabled` | Master switch for invoking sub-agents. |
| `delegation.max_depth` | Maximum nesting depth (1–10, default 3). |
| `delegation.allowed_helpers` | Explicit allow-list of invocable helper IDs. |
| `delegation.allowed_categories` | Category-based allow-list. |
| `delegation.runtime_discovery` | Whether the agent can query the catalog at runtime. |
| `delegation.budget_strategy` | `proportional`, `fixed_ceiling`, or `unlimited`. |
| `callable` | Whether this helper can be invoked as a sub-agent by others. |
| `protocols` | Communication protocols: `structured`, `streaming`, `negotiation`. |
| `max_interaction_rounds` | Max interaction rounds per run (1–100, default 10). |
| `max_concurrent_sub_agents` | Max concurrent child runs (1–20, default 5). |

Runtime types: `SubAgentRequest`, `SubAgentResult`, `AgentNegotiation`, `ReceiptChain` in `packages/protocol/src/agent/index.ts`.

### Memory Configuration — `manifest.memory`

Controls context retention across runs.

| Field | Description |
| --- | --- |
| `enabled` | Master switch for memory. |
| `namespaces[]` | Named memory buckets with scope, TTL, and max entries. |
| `namespaces[].scope` | Granularity: `global`, `tenant`, `user`, `session`. |
| `namespaces[].ttl_seconds` | Time-to-live (0 = no expiry). |
| `feedback.enabled` | Whether the helper accepts post-run feedback. |
| `feedback.types` | Accepted types: `rating`, `thumbs`, `text`, `correction`. |
| `feedback.adaptive` | Whether feedback influences future runs. |
| `context_sources` | Auto-populated context: `run_history`, `interaction_history`, `feedback_history`. |
| `max_context_tokens` | Max tokens for assembled context (0–128000, default 4096). |

Runtime types: `MemoryEntry`, `MemoryQuery`, `RunFeedback`, `RunContext` in `packages/protocol/src/agent/index.ts`.

### Extended API Types

| Type | Description |
| --- | --- |
| `AgentRunStatusSchema` | Adds `awaiting_interaction`, `awaiting_sub_agent` statuses. |
| `InteractionEventSchema` | Events for interaction lifecycle (requested, responded, timed out). |
| `SubAgentEventSchema` | Events for delegation lifecycle (requested, started, succeeded, failed). |
| `AgentRunResponseSchema` | Extended run response with parent/group/depth, active interaction, sub-agent list. |

### Temporal Signals (Agent Evolution)

| Signal | Direction | Description |
| --- | --- | --- |
| `INTERACTION_RESPONSE_SIGNAL` | Control plane → Workflow | Resume paused workflow with interaction response. |
| `SUB_AGENT_REQUEST_SIGNAL` | Workflow ↔ Orchestrator | Request sub-agent invocation. |
| `SUB_AGENT_RESULT_SIGNAL` | Orchestrator → Workflow | Return sub-agent result. |
| `MEMORY_WRITE_SIGNAL` | Workflow → Activity | Write memory entry after successful run. |

All signal payloads are Zod-validated via schemas in `packages/temporal-contracts/src/index.ts`.

---

## Universal Model Adapter Schemas

> Added March 2026. See `docs/universal-model-adapter.md` for the protocol specification.

The Universal Model Adapter (UMA) defines how Temir interacts with any AI model. Schemas live in `packages/protocol/src/adapter/index.ts`.

### Model Adapter Configuration — `ModelAdapterConfigSchema`

Describes how to invoke a specific AI model.

| Field | Description |
| --- | --- |
| `adapter_type` | Protocol type: `http`, `streaming`, `websocket`, `grpc`, `async_job`, `file_exchange`, `embedded`, `custom`. |
| `model_type` | Categorizes the model: `text_generation`, `image_generation`, `video_generation`, `audio_generation`, `speech_to_text`, `text_to_speech`, `embedding`, `classification`, `object_detection`, `segmentation`, `translation`, `summarization`, `code_generation`, `multimodal`, `interactive`, `custom`. |
| `interaction_mode` | Invocation pattern: `request_response`, `streaming`, `bidirectional`, `async_callback`, `long_polling`. |
| `endpoint` | Base URL for the model endpoint. |
| `auth` | Authentication: `api_key`, `bearer`, `oauth2`, `custom` with header/key/token. |
| `retry_policy` | Max attempts, backoff strategy, retryable status codes. |
| `timeout_ms` | Per-invocation timeout. |
| `input_mapping` / `output_mapping` | JSONPath-style mappings between manifest I/O and model I/O. |
| `pricing` | Cost model: `per_token`, `per_request`, `per_second`, `per_image`, `per_minute` with unit costs. |

### Model Capabilities — `ModelCapabilitiesSchema`

Declares what a model can do.

| Field | Description |
| --- | --- |
| `streaming` | Whether the model supports streaming output. |
| `batch` | Whether the model supports batch inference. |
| `tool_use` | Whether the model supports function/tool calling. |
| `vision` | Whether the model accepts image inputs. |
| `audio` | Whether the model accepts/produces audio. |
| `max_tokens` | Maximum token limit. |
| `max_images` / `max_files` | Input limits. |
| `supported_formats` | List of accepted input/output formats. |

### Adapter Output — `AdapterOutputSchema`

Normalized model output format.

| Field | Description |
| --- | --- |
| `content_type` | MIME-style content type of the output. |
| `data` | Output data (inline string/base64, URL reference, S3 reference, or multi-part). |
| `metadata` | Model-specific metadata (tokens, duration, model version). |
| `cost` | Computed cost in minor currency units. |

### Adapter Events

Adapter invocations emit a stream of typed events:

| Event Type | Description |
| --- | --- |
| `adapter_started` | Invocation initiated (model, adapter type, estimated cost). |
| `adapter_progress` | Progress update (percentage, stage). |
| `adapter_chunk` | Streaming output chunk (for progressive rendering). |
| `adapter_interaction_needed` | Model requires human input to continue. |
| `adapter_cost_tick` | Incremental cost update. |
| `adapter_completed` | Invocation finished (outputs, final cost, receipt fragment). |
| `adapter_failed` | Invocation failed (error, retry info). |

### Receipt Fragment — `ReceiptFragmentSchema`

Per-invocation cost record linked to the parent receipt.

| Field | Description |
| --- | --- |
| `invocation_id` | Unique invocation identifier. |
| `model_id` / `adapter_type` | What was invoked and how. |
| `started_at` / `completed_at` | Timestamps. |
| `cost_minor` / `currency` | Total invocation cost. |
| `token_usage` | Prompt/completion/total tokens (if applicable). |
| `status` | `succeeded`, `failed`, `cancelled`. |

### Manifest Extensions

The `HelperManifestSchema` (in `packages/protocol/src/manifest/index.ts`) includes optional fields for model integration:

| Field | Description |
| --- | --- |
| `model_type` | Model type enum (links to `ModelType`). |
| `adapter` | Inline adapter configuration (subset of `ModelAdapterConfigSchema`). |
| `model_capabilities` | Declared capabilities (subset of `ModelCapabilitiesSchema`). |

---

## Live Receipt Stream / Cost Event Schemas

> Added March 2026. See `docs/live-receipt-stream.md` for the full specification.

Cost events provide real-time cost transparency during AI orchestration. Schemas live in `packages/protocol/src/cost/index.ts`.

### Cost Event — `CostEventSchema`

A discriminated union of event types streamed during model execution.

| Event Type | Description |
| --- | --- |
| `cost_session_started` | Cost tracking begins for a run (budget ceiling, currency). |
| `cost_tick` | Incremental cost update from a source model (cumulative + delta). |
| `cost_estimate` | Revised total estimate mid-execution. |
| `cost_warning` | Budget threshold crossed (50%, 75%, 90%, 100%). |
| `cost_session_completed` | Final cost summary (total, breakdown, receipt ID). |

### Cost Line Item — `CostLineItemSchema`

Per-source cost breakdown entry.

| Field | Description |
| --- | --- |
| `source` | Model/tool identifier. |
| `source_type` | `model`, `tool`, `platform`, `delegation`. |
| `cost_minor` / `currency` | Amount in minor units. |
| `quantity` / `unit` | Usage quantity (tokens, seconds, requests, images). |
| `description` | Human-readable cost description. |

### Cost Tracker State — `CostTrackerStateSchema`

Accumulated state for a cost-tracking session.

| Field | Description |
| --- | --- |
| `run_id` | Associated run. |
| `cumulative_minor` | Total cost so far. |
| `budget_ceiling_minor` | Budget limit (if set). |
| `source_costs` | Map of source → accumulated cost. |
| `source_statuses` | Map of source → status (running/completed/failed). |
| `warnings_emitted` | Set of threshold warnings already sent. |
| `status` | `active`, `completed`, `budget_exceeded`. |

### Builder Earning Event — `BuilderEarningEventSchema`

Real-time builder earnings during execution.

| Field | Description |
| --- | --- |
| `builder_id` | Builder account. |
| `earning_minor` | Accumulated earnings so far. |
| `platform_fee_minor` | Platform take accumulated. |
| `sources` | Per-model contribution to builder earnings. |

### Python SDK Types

All adapter and cost event types are mirrored in `packages/sdk-python/temir/types.py` as Python `Enum`s and `dataclass`es:

- `AdapterType`, `ModelType`, `ModelInteractionMode`, `CostEventType`, `RenderMode` enums
- `ModelCapabilities`, `AdapterConfig`, `AdapterOutput`, `CostSource`, `CostLineItem`, `CostEvent`, `ReceiptFragment`, `RenderRequest` dataclasses
