# Technical Deep-Dive: Critical Architectural Areas

Status: Active  
Owner: Platform / Engineering  
Created: December 2025  
Last Updated: March 2026

This document provides an in-depth analysis of the critical architectural subsystems in Temir, with specific recommendations for hardening, scalability, and long-term maintainability.

---

## Table of Contents

1. [Temporal Workflow Orchestration](#1-temporal-workflow-orchestration)
2. [Ledger & Double-Entry Accounting](#2-ledger--double-entry-accounting)
3. [Run Token & Security Model](#3-run-token--security-model)
4. [Execution Plane & Tool Proxies](#4-execution-plane--tool-proxies)
5. [Observability Strategy](#5-observability-strategy)
6. [Cross-Cutting Recommendations](#6-cross-cutting-recommendations)

---

## 1. Temporal Workflow Orchestration

### Current Implementation Analysis

The run orchestration workflow (`apps/temporal-worker/src/workflows/run.ts`) demonstrates solid foundational patterns:

**Strengths:**

| Pattern               | Implementation                                   | Assessment                                                       |
| --------------------- | ------------------------------------------------ | ---------------------------------------------------------------- |
| Activity Separation   | `shortActivities` vs `dispatchActivities`        | ✅ Correct. Different timeout profiles for different operations. |
| Cancellation Handling | `cancelRunSignal` + `condition()` backoff        | ✅ Correct. Graceful cancellation with cleanup.                  |
| Retry Policies        | Exponential backoff with jitter (5s → 30s)       | ✅ Correct. Prevents thundering herd.                            |
| Non-Retryable Errors  | `BadRequest`, `NotFound`, `BudgetExceeded`, etc. | ✅ Correct. Business errors don't retry.                         |
| Heartbeats            | 10s interval during dispatch                     | ✅ Correct. Enables quick cancellation detection.                |

**Architecture Diagram:**

```
┌──────────────────────────────────────────────────────────────────────────┐
│                    runOrchestratorWorkflow                               │
│                                                                          │
│  ┌────────────┐    ┌────────────────────┐    ┌────────────────────────┐  │
│  │ markRunAs  │───▶│  dispatchWithRetry │───▶│     finalizeRun        │  │
│  │  Running   │    │  (3 attempts max)  │    │ (succeeded/failed/     │  │
│  │            │    │                    │    │  cancelled)            │  │
│  └────────────┘    │  ┌──────────────┐  │    └────────────────────────┘  │
│                    │  │ attemptDispatch│ │                               │
│                    │  │  + heartbeat   │ │                               │
│                    │  │  every 10s     │ │                               │
│                    │  └──────────────┘  │                               │
│                    └────────────────────┘                               │
│                                                                          │
│  ◀─────────── cancelRunSignal (external) ─────────────▶                 │
│      checked at: start, each retry attempt, during backoff              │
└──────────────────────────────────────────────────────────────────────────┘
```

### Identified Gaps

#### Gap 1.1: Missing Trace Context Propagation

**Status:** ✅ Implemented

**Implementation:**

- Workflow start captures W3C trace context into `RunWorkflowInput.traceContext` (`apps/api/src/modules/runs/runs.service.ts`).
- Temporal worker extracts/injects this carrier for internal control-plane calls and dispatch targets (`apps/temporal-worker/src/observability/trace-context.ts`, `apps/temporal-worker/src/activities/*.ts`).

#### Gap 1.2: No Workflow Search Attributes

**Status:** ✅ Implemented

Search attributes are set inside the workflow via `upsertSearchAttributes` using
`TemirRunId`, `TemirTenantId`, `TemirHelperId`, `TemirSurface`, `TemirInstallId` (`apps/temporal-worker/src/workflows/run.ts`).

Register attributes in your Temporal cluster with `make temporal-search-attrs` (`scripts/register-temporal-search-attributes.sh`).

#### Gap 1.3: Missing Timeout Enforcement at Workflow Level

**Status:** ✅ Implemented

Workflow timeouts are enforced in the Temporal client (`apps/api/src/modules/runs/temporal.client.ts`).

#### Gap 1.4: Activity Timeout Hierarchy Mismatch

**Status:** ✅ Implemented

Dispatch activity timeouts and heartbeat intervals are aligned (`apps/temporal-worker/src/workflows/run.ts`, `apps/temporal-worker/src/activities/run.ts`).

---

## 2. Ledger & Double-Entry Accounting

### Current Implementation Analysis

The ledger system (`apps/api/src/modules/ledger/ledger.service.ts` + `run-ledger.builder.ts`) is well-designed:

**Strengths:**

| Feature                  | Implementation                                | Assessment                             |
| ------------------------ | --------------------------------------------- | -------------------------------------- |
| Double-Entry Enforcement | `LedgerPostingSchema` with balance refinement | ✅ Zod validates sum = 0 before insert |
| Idempotency              | `ON CONFLICT (idempotency_key) DO NOTHING`    | ✅ Safe for retries                    |
| Raw SQL                  | No ORM for ledger writes                      | ✅ Explicit, auditable                 |
| Account Auto-Creation    | `ensureAccounts()` upsert                     | ✅ Handles new accounts gracefully     |
| Rounding Correction      | Imbalance added to helper owner               | ✅ Ensures debits = credits            |

**Entry Flow:**

```
Run Success
    │
    ▼
buildRunLedgerEntries(run, manifest)
    │
    ├── Debit: balance:tenant:{tenantId}     (-priceMinor)
    │
    ├── Credit: platform_revenue              (+platformTakeMinor)
    │
    ├── Credit: publisher:{ownerAccountId}    (+helperAmount)
    │
    └── Credit: publisher:{dependency}        (+dependencySplit) × N
    │
    ▼
LedgerService.recordPosting(entries)
    │
    ├── Validate via LedgerPostingSchema (sum must = 0)
    │
    ├── ensureAccounts() (upsert accounts)
    │
    └── Transaction: INSERT with idempotency_key
```

### Identified Gaps

#### Gap 2.1: No Refund Ledger Implementation

**Issue:** The spec mentions "refunds: reversal entries linked to run_id" but `LedgerService` has no `recordRefund()` method.

**Recommended Implementation:**

```typescript
// In ledger.service.ts

interface RefundInput {
  runId: string;
  tenantId: string;
  refundMinor: number;
  currency: string;
  reason: string;
  originalPostingKey?: string; // For linking
}

async recordRefund(input: RefundInput): Promise<void> {
  const entries: LedgerEntryInput[] = [
    {
      run_id: input.runId,
      account_id: `balance:tenant:${input.tenantId}`,
      account_type: 'liability',
      direction: 'credit', // Reverse: credit back to tenant
      minor: input.refundMinor,
      currency: input.currency,
      description: `Refund: ${input.reason}`,
      idempotency_key: `${input.runId}:refund:${Date.now()}`,
      metadata: { reason: input.reason, original: input.originalPostingKey },
    },
    {
      run_id: input.runId,
      account_id: 'refunds',
      account_type: 'contra',
      direction: 'debit', // Contra-revenue
      minor: input.refundMinor,
      currency: input.currency,
      description: `Refund: ${input.reason}`,
      idempotency_key: `${input.runId}:refund:contra:${Date.now()}`,
      metadata: { reason: input.reason },
    },
  ];

  await this.recordPosting(entries);
}
```

#### Gap 2.2: Missing Ledger Balance Query

**Issue:** The `TenantBalanceService` likely queries ledger, but the ledger service doesn't expose a proper balance calculation method.

**Recommended Addition:**

```typescript
// In ledger.service.ts

async getAccountBalance(accountId: string): Promise<{
  balance: number;
  currency: string;
  lastEntry: string | null;
}> {
  const result = await this.ledgerDb.query<{
    balance: string;
    currency: string;
    last_ts: string | null;
  }>(
    `
    SELECT
      COALESCE(SUM(
        CASE
          WHEN direction = 'credit' THEN minor
          WHEN direction = 'debit' THEN -minor
          ELSE 0
        END
      ), 0) as balance,
      COALESCE(MAX(currency), 'USD') as currency,
      MAX(ts) as last_ts
    FROM app_ledger.ledger_entries
    WHERE account_id = $1
    `,
    [accountId]
  );

  return {
    balance: Number(result.rows[0]?.balance ?? 0),
    currency: result.rows[0]?.currency ?? 'USD',
    lastEntry: result.rows[0]?.last_ts ?? null,
  };
}
```

#### Gap 2.3: No SERIALIZABLE Enforcement in Code

**Issue:** The `docs/data-access.md` specifies `SERIALIZABLE` isolation for ledger, but `LedgerDbService.runInTransaction` doesn't enforce this.

**Verification Required:**

Check `apps/api/src/database/ledger-db.service.ts`:

```typescript
// SHOULD be:
async runInTransaction<T>(handler: (tx: PoolClient) => Promise<T>): Promise<T> {
  const client = await this.pool.connect();
  try {
    await client.query('BEGIN ISOLATION LEVEL SERIALIZABLE');
    const result = await handler(client);
    await client.query('COMMIT');
    return result;
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
}
```

#### Gap 2.4: Hosting Cost Entries Only for Platform-Hosted

**Issue:** `buildHostingCostEntries()` in `RunsService` correctly limits to `platform_hosted` profile, but there's no corresponding hosting credit top-up flow.

**Required Flow:**

1. Builder purchases hosting credits via Stripe
2. Credit `hosting:tenant:{builderId}` account
3. Runs debit this account per `platformCostMinor`
4. Expose balance in Builder Dashboard

---

## 3. Run Token & Security Model

### Current Implementation Analysis

The Run Token system (`apps/api/src/modules/runs/run-token.service.ts`) implements JWT-based capability tokens:

**Strengths:**

| Feature          | Implementation            | Assessment               |
| ---------------- | ------------------------- | ------------------------ |
| Ed25519 Signing  | `jose` library with EdDSA | ✅ Modern, fast, secure  |
| Short TTL        | 60 seconds default        | ✅ Limits replay window  |
| KID in Header    | `calculateJwkThumbprint`  | ✅ Supports key rotation |
| JWKS Endpoint    | `getJwks()` method        | ✅ Standard verification |
| Claim Validation | `RunTokenSchema.parse()`  | ✅ Type-safe claims      |

**Token Claims Structure:**

```json
{
  "iss": "temir.control-plane",
  "sub": "run_01HF...",
  "aud": ["hosts", "proxies"],
  "helper_id": "invoice-helper",
  "version": "1.0.0",
  "install_id": "inst_...",
  "tenant_id": "acme-co",
  "surface": "slack",
  "allow_connectors": ["slack", "xero"],
  "allow_domains": ["api.xero.com", "files.slack.com"],
  "data_classes": ["financial"],
  "max_budget_minor": 50,
  "currency": "USD",
  "max_duration_ms": 60000,
  "max_model_tokens": 100000,
  "iat": 1757422992,
  "exp": 1757423052,
  "jti": "uuid"
}
```

### Identified Gaps

#### Gap 3.1: Development Key in Production Risk

**Issue:** `DEFAULT_DEV_ED25519_PRIVATE_KEY` is hardcoded. If `RUN_TOKEN_PRIVATE_KEY` is not set, production uses the dev key.

**Current:**

```typescript
const privateKeyPem =
  this.config.get<string>('RUN_TOKEN_PRIVATE_KEY') ?? DEFAULT_DEV_ED25519_PRIVATE_KEY;
```

**Recommended:**

```typescript
private async loadSigningKey(): Promise<KeyLike> {
  const privateKeyPem = this.config.get<string>('RUN_TOKEN_PRIVATE_KEY');

  if (!privateKeyPem) {
    if (process.env.NODE_ENV === 'production') {
      throw new Error('RUN_TOKEN_PRIVATE_KEY must be set in production');
    }
    this.logger.warn(
      'RUN_TOKEN_PRIVATE_KEY not configured; using development fallback. ' +
      'This is NOT safe for production.'
    );
    return importPKCS8(DEFAULT_DEV_ED25519_PRIVATE_KEY, this.algorithm);
  }

  return importPKCS8(privateKeyPem, this.algorithm);
}
```

#### Gap 3.2: No Key Rotation Strategy

**Issue:** There's no mechanism to rotate keys without downtime. The JWKS only exposes one key.

**Recommended Pattern:**

```typescript
// Support multiple active keys
private signingKeys: Map<string, { key: KeyLike; createdAt: Date }> = new Map();
private currentKid: string | undefined;

async getJwks(): Promise<{ keys: JWK[] }> {
  // Return all active keys (current + previous for rotation window)
  const keys: JWK[] = [];
  for (const [kid, { key }] of this.signingKeys) {
    const jwk = await exportJWK(key);
    keys.push({ ...jwk, kid, use: 'sig', alg: this.algorithm });
  }
  return { keys };
}

async rotateKey(): Promise<void> {
  // 1. Generate new key pair
  // 2. Add to signingKeys with new KID
  // 3. Set as currentKid
  // 4. Keep old key for TTL window (e.g., 5 minutes)
  // 5. Remove old key after window
}
```

#### Gap 3.3: Host Agent JWKS Cache TTL

**Issue:** The Host Agent caches JWKS for 300 seconds, but Run Tokens have 60-second TTL. If a key rotates, hosts may reject valid tokens for up to 5 minutes.

**Location:** `apps/host-agent/main.go`

```go
jwksCacheTTL := time.Duration(mustParseInt(envOrDefault("RUN_TOKEN_JWKS_CACHE_TTL_SECONDS", "300"))) * time.Second
```

**Recommendation:** Reduce to 60 seconds or implement cache-busting on key miss:

```go
func (c *jwksCache) getKey(ctx context.Context, kid string) (ed25519.PublicKey, error) {
  c.mu.RLock()
  if key, ok := c.keys[kid]; ok && time.Now().Before(c.expiresAt) {
    c.mu.RUnlock()
    return key, nil
  }
  c.mu.RUnlock()

  // Key not found or cache expired - refresh
  if err := c.refresh(ctx); err != nil {
    return nil, err
  }

  // Check again after refresh
  c.mu.RLock()
  defer c.mu.RUnlock()
  if key, ok := c.keys[kid]; ok {
    return key, nil
  }

  // Still not found after refresh - this is a real error
  return nil, fmt.Errorf("kid %s not found in JWKS", kid)
}
```

---

## 4. Execution Plane & Tool Proxies

### Current Architecture (as implemented)

Temir uses Temporal to orchestrate runs, but execution happens in separate “planes” depending on `manifest.host_requirements.level`:

- **L1 External Webhook**: Temporal worker posts directly to the manifest webhook URL and registers a receipt via the internal API.
- **L2 Native Container (Platform‑hosted)**: Temporal worker calls the Host Controller (internal API). The Host Controller creates a **per‑run Kubernetes Job**, monitors completion, extracts structured outputs from logs (Runner Output Contract), and performs cleanup.
- **Host Agent (BYOH / optional)**: A legacy/optional adapter for environments where builders/operators run their own host. It is **not** the default platform L2/L3 execution path.

### Host Controller (Platform‑Hosted L2/L3)

**Responsibilities:**

1. Idempotent create/read/delete of K8s Jobs.
2. Inject execution context into the pod (`TEMIR_RUN_TOKEN`, `TEMIR_TOOL_PROXY_URL`, `TEMIR_INPUTS`, plus metadata env vars).
3. Poll job/pod status and retrieve logs for output extraction.
4. Cleanup per‑run K8s resources (run token secret, inputs configmap, job TTL).

**Primary code locations:**

- `apps/api/src/modules/host-controller/host-controller.service.ts`
- `apps/api/src/modules/host-controller/k8s-client.service.ts`

### Tool Proxies

Tool proxies provide a hardened egress surface for runner containers and other execution planes.

**HTTP Proxy (`apps/proxies/http-proxy/src/index.js`):**

- Accepts requests on `/invoke`.
- Verifies `x-temir-run-token` (Run Token), enforces `allow_domains`, strips `x-temir-*` headers, caps body size, and applies timeouts.

**Slack Proxy (`apps/proxies/slack-proxy/src/index.js`):**

- Verifies Run Token and connector permissions, restricts to Slack domains, strips internal headers, rate limits.

**Runner usage pattern (L2 containers):**

- Call `TEMIR_TOOL_PROXY_URL` with header `x-temir-run-token: $TEMIR_RUN_TOKEN`.

### Identified Gaps (high-priority)

#### Gap 4.1: BYOH Host Agent Contract Drift Risk

If BYOH remains a supported path, the Go Host Agent should not manually maintain Run Token claim structs.

**Recommendation:** generate Go types from `@temir/schemas` (export JSON Schema from Zod → `go generate` → CI drift check).

#### Gap 4.2: Strengthen Internal Service Identity

Internal endpoints are currently protected by bearer tokens. For production hardening:

- Prefer **mTLS** (service identity) on internal HTTP, plus network policies.
- Keep tokens as an additional authorization layer (defense in depth), not the only identity signal.

#### Gap 4.3: Output Contract Validation

The Runner Output Contract is foundational for correctness. Add:

- a canonical “hello outputs” runner image for E2E verification
- contract tests that fail fast when outputs are missing/malformed

#### Gap 4.4: Correlation‑Friendly Proxy Logging

Ensure tool proxies log `run_id`, `tenant_id`, and `helper_id` (derived from verified claims) for operational forensics and latency attribution.

---

## 5. Observability Strategy

### Current State

**Existing:**

- Prometheus metrics in Host Agent (`temir_host_runs_*`)
- Structured logging via `slog` (Host Agent) and Pino/Fastify (Proxies)
- Basic correlation ID via `x-temir-run-id` header
- `apps/api/src/observability/correlation.ts` (minimal)

**Missing:**

- OpenTelemetry traces
- Trace propagation between services
- Standardized log format across all services
- Metrics in API and Temporal Worker
- Alerting rules

### Recommended Observability Architecture

```
┌─────────────────────────────────────────────────────────────────────────┐
│                        OpenTelemetry Collector                          │
│                                                                          │
│  ┌──────────────┐  ┌──────────────┐  ┌──────────────┐                   │
│  │   Traces     │  │    Logs      │  │   Metrics    │                   │
│  │  (Tempo)     │  │   (Loki)     │  │ (Prometheus) │                   │
│  └──────────────┘  └──────────────┘  └──────────────┘                   │
│         ▲                 ▲                 ▲                            │
└─────────┼─────────────────┼─────────────────┼────────────────────────────┘
          │                 │                 │
    ┌─────┴─────┐     ┌─────┴─────┐     ┌─────┴─────┐
    │    API    │     │  Temporal │     │   Host    │
    │  (NestJS) │     │  Worker   │     │   Agent   │
    └───────────┘     └───────────┘     └───────────┘
```

### Implementation Plan

#### Step 5.1: Add OpenTelemetry to API

```typescript
// apps/api/src/observability/otel.ts
import { NodeSDK } from '@opentelemetry/sdk-node';
import { getNodeAutoInstrumentations } from '@opentelemetry/auto-instrumentations-node';
import { OTLPTraceExporter } from '@opentelemetry/exporter-trace-otlp-http';
import { OTLPMetricExporter } from '@opentelemetry/exporter-metrics-otlp-http';
import { Resource } from '@opentelemetry/resources';
import { SEMRESATTRS_SERVICE_NAME } from '@opentelemetry/semantic-conventions';

export function initOtel() {
  const sdk = new NodeSDK({
    resource: new Resource({
      [SEMRESATTRS_SERVICE_NAME]: 'temir-api',
    }),
    traceExporter: new OTLPTraceExporter({
      url: process.env.OTEL_EXPORTER_OTLP_ENDPOINT || 'http://localhost:4318/v1/traces',
    }),
    metricReader: new OTLPMetricExporter({
      url: process.env.OTEL_EXPORTER_OTLP_ENDPOINT || 'http://localhost:4318/v1/metrics',
    }),
    instrumentations: [getNodeAutoInstrumentations()],
  });

  sdk.start();

  process.on('SIGTERM', () => {
    sdk.shutdown().then(() => process.exit(0));
  });
}
```

#### Step 5.2: Standardized Correlation Fields

All logs MUST include these fields when available:

| Field        | Source                | Format         |
| ------------ | --------------------- | -------------- |
| `trace_id`   | OpenTelemetry context | 32-char hex    |
| `span_id`    | OpenTelemetry context | 16-char hex    |
| `run_id`     | Request/context       | `run_` prefix  |
| `tenant_id`  | JWT/context           | String         |
| `helper_id`  | Request/context       | Slug           |
| `install_id` | Request/context       | `inst_` prefix |
| `surface`    | Request/context       | Enum           |
| `host_id`    | Environment           | String         |

#### Step 5.3: Trace Propagation

```typescript
// NestJS interceptor for trace context
@Injectable()
export class TraceContextInterceptor implements NestInterceptor {
  intercept(context: ExecutionContext, next: CallHandler): Observable<any> {
    const request = context.switchToHttp().getRequest();
    const span = trace.getActiveSpan();

    if (span) {
      // Add custom attributes
      span.setAttribute('temir.run_id', request.headers['x-temir-run-id'] || '');
      span.setAttribute('temir.tenant_id', request.user?.tenantId || '');
    }

    return next.handle();
  }
}
```

#### Step 5.4: Key Metrics to Instrument

| Metric                           | Type      | Labels                           | Source     |
| -------------------------------- | --------- | -------------------------------- | ---------- |
| `temir_runs_total`               | Counter   | `status`, `surface`, `helper_id` | API        |
| `temir_run_duration_ms`          | Histogram | `surface`, `helper_id`           | Temporal   |
| `temir_ledger_postings_total`    | Counter   | `type` (charge/refund)           | API        |
| `temir_host_dispatch_latency_ms` | Histogram | `source`, `host_id`              | Host Agent |
| `temir_proxy_requests_total`     | Counter   | `proxy`, `status`                | Proxies    |
| `temir_tenant_balance_minor`     | Gauge     | `tenant_id`                      | API        |

---

## 6. Universal Model Adapter & Live Cost Stream

> Added March 2026. See `docs/universal-model-adapter.md`, `docs/live-receipt-stream.md`, and `docs/temir-ai-vision.md`.

### Architecture Overview

The Universal Model Adapter (UMA) introduces a protocol-agnostic layer between the Temporal workflow engine and external AI models:

```
┌───────────────────────────────────────────────────────────────────────────┐
│                     Model Adapter Architecture                            │
│                                                                           │
│  ┌──────────┐    ┌──────────────┐    ┌──────────────┐    ┌─────────────┐ │
│  │ Temporal  │───▶│ dispatchModel│───▶│ BaseAdapter  │───▶│ External    │ │
│  │ Workflow  │    │ Adapter      │    │ (Python)     │    │ AI Model    │ │
│  │          │    │ (TS Activity)│    │              │    │             │ │
│  └──────────┘    └──────┬───────┘    └──────┬───────┘    └─────────────┘ │
│                         │                   │                             │
│                         │ POST cost-events  │ adapter events              │
│                         ▼                   │                             │
│                  ┌──────────────┐            │                             │
│                  │ CostTracker  │◀───────────┘                             │
│                  │ Service      │                                          │
│                  │ (NestJS)     │                                          │
│                  └──────┬───────┘                                          │
│                         │ SSE                                              │
│                         ▼                                                  │
│                  ┌──────────────┐                                          │
│                  │ RunEvents    │──▶ Client (CostTicker, DirectorRunView)  │
│                  │ Emitter      │                                          │
│                  └──────────────┘                                          │
└───────────────────────────────────────────────────────────────────────────┘
```

### Adapter Dispatch Path

1. `runOrchestratorWorkflow` checks `input.adapterConfig` — if present, routes to `modelAdapterActivities.dispatchModelAdapter` instead of the standard dispatch path.
2. The Temporal activity (`apps/temporal-worker/src/activities/model-adapter.ts`) resolves the adapter type, invokes the model, emits cost events to the internal API, and reports heartbeat progress.
3. `CostTrackerService` (`apps/api/src/modules/runs/cost-tracker.service.ts`) maintains in-memory per-run cost state, checks budget thresholds, and emits events via `RunEventsEmitter`.
4. Frontend hooks (`useCostStream`) consume cost events from the existing SSE channel and update the `CostTicker` and `DirectorRunView` components.

### Python Adapter Hierarchy

```
BaseAdapter (abstract)
├── HttpAdapter          HTTP request/response (REST APIs)
├── StreamingAdapter     SSE/chunked (LLM streaming)
├── WebSocketAdapter     Bidirectional (planned)
├── GrpcAdapter          Protocol Buffers (planned)
├── AsyncJobAdapter      Submit + poll (planned)
└── CustomAdapter        Builder-defined (planned)
```

Each adapter:
- Handles authentication, retries, and timeout enforcement
- Emits lifecycle events (`started`, `progress`, `chunk`, `cost_tick`, `completed`/`failed`)
- Produces a `ReceiptFragment` on completion
- Supports cancellation via `CancellationToken`

### Database Schema (V22)

The `V22__universal_model_adapter.sql` migration adds:
- `helpers.model_type` — categorizes the helper's underlying AI model
- `helper_versions.adapter_config` — JSONB adapter configuration
- `helper_versions.model_capabilities` — JSONB capability flags
- `runs.model_type`, `runs.adapter_type` — tracking per run
- `cost_events` — streaming cost event persistence
- `adapter_invocations` — receipt fragment storage

### Identified Gaps

#### Gap 6.1: Missing Repository Layer for Cost Events

**Issue:** `CostTrackerService` accumulates costs in memory but there is no repository class to persist `cost_events` to the database table created in V22.

**Recommendation:** Create `CostEventsRepository` with methods for `insertCostEvent()`, `getCostEventsByRunId()`, and `getAggregatedCostByRunId()`. Use the existing Kysely pattern from other repositories.

#### Gap 6.2: Adapter Config Extraction in RunsService

**Issue:** `RunsService.createRun()` does not yet extract `adapterConfig` from a helper version's manifest and pass it to `RunWorkflowInput`.

**Recommendation:** When creating a run for a helper that has `adapter_config` in its version record, include it in the Temporal workflow input so the router can dispatch to the adapter path.

#### Gap 6.3: WebSocket Adapter for Director Mode Steering

**Issue:** Director Mode steering (user sends mid-execution guidance) requires a bidirectional channel. The current adapter implementations only support unidirectional (HTTP, SSE).

**Recommendation:** Implement `WebSocketAdapter` that maintains a persistent connection during model invocation, supporting both output streaming and input injection.

#### Gap 6.4: Cost Event Validation

**Issue:** The internal endpoint `POST /v1/internal/runs/:id/cost-events` accepts raw JSON without a formal DTO or Zod validation.

**Recommendation:** Add a `CostEventDto` using the Zod schemas from `packages/protocol/src/cost/index.ts` with NestJS `@UsePipes(ZodValidationPipe)`.

---

## 7. Cross-Cutting Recommendations

### 6.1 Contract Codegen Pipeline

**Priority: P0**

Create a unified pipeline that generates types from `@temir/schemas`:

```yaml
# .github/workflows/contracts.yml
name: Contract Validation

on:
  push:
    paths:
      - 'packages/schemas/**'

jobs:
  validate:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4

      - name: Generate JSON Schemas
        run: pnpm --filter @temir/schemas export:json-schema

      - name: Generate Go Types
        run: |
          cd apps/host-agent
          go generate ./...

      - name: Generate API Client Types
        run: pnpm --filter @temir/api-client codegen

      - name: Check for Drift
        run: |
          git diff --exit-code || {
            echo "Contract drift detected. Regenerate types and commit."
            exit 1
          }
```

### 6.2 E2E Test Harness

**Priority: P0**

```typescript
// apps/api/test/e2e/run-lifecycle.e2e-spec.ts
describe('Run Lifecycle E2E', () => {
  let app: INestApplication;
  let db: Kysely<AppControlDatabase>;

  beforeAll(async () => {
    // Start Testcontainers for Postgres, Redis, Temporal
    app = await createTestApp();
    db = app.get(CONTROL_DB_KYSELY);
  });

  it('should complete run with receipt and balanced ledger', async () => {
    // 1. Create install
    const install = await createTestInstall();

    // 2. Start run
    const { runId } = await request(app.getHttpServer())
      .post('/v1/runs')
      .send({
        installId: install.install_id,
        helperId: install.helper_id,
        helperVersion: '1.0.0',
        tenantId: install.tenant_id,
        surface: 'api',
        priceMinor: 100,
        currency: 'USD',
        inputs: {},
      })
      .expect(200);

    // 3. Wait for completion (poll or SSE)
    const finalRun = await waitForRunStatus(runId, ['succeeded', 'failed'], 30000);
    expect(finalRun.status).toBe('succeeded');

    // 4. Verify receipt exists and is signed
    const receipt = await request(app.getHttpServer()).get(`/v1/runs/${runId}/receipt`).expect(200);
    expect(receipt.body.json.schema).toBe('temir.receipt.v1');
    expect(receipt.body.json.signature.alg).toBe('EdDSA');

    // 5. Verify ledger balance
    const entries = await getLedgerEntriesForRun(runId);
    const debits = entries.filter((e) => e.direction === 'debit').reduce((s, e) => s + e.minor, 0);
    const credits = entries
      .filter((e) => e.direction === 'credit')
      .reduce((s, e) => s + e.minor, 0);
    expect(debits).toBe(credits);
  });
});
```

### 6.3 Security Checklist

Before production deployment, verify:

- [ ] `RUN_TOKEN_PRIVATE_KEY` is set from secure secret management
- [ ] `INTERNAL_API_TOKEN` is unique per environment, not `dev-internal-token`
- [ ] `N8N_HMAC_SECRET` is set for webhook signature verification
- [ ] `ALLOW_INSECURE_HTTP=false` in HTTP Proxy
- [ ] HTTPS enforced on all external endpoints
- [ ] Rate limiting enabled on all public endpoints
- [ ] CORS configured restrictively
- [ ] Database credentials in secret manager, not env files

### 6.4 Performance Baseline

Establish SLOs before scaling:

| Metric                                  | Target  | Measurement                     |
| --------------------------------------- | ------- | ------------------------------- |
| Run creation latency (p95)              | < 200ms | API → DB → Response             |
| Run total latency (p95, simple helpers) | < 5s    | API → Temporal → Host → Receipt |
| SSE event delivery latency              | < 100ms | Event publish → Client receive  |
| Ledger posting latency (p99)            | < 50ms  | LedgerService.recordPosting     |
| Receipt signing latency (p99)           | < 20ms  | Ed25519 sign                    |

---

## Summary: Prioritized Action Items

| Priority | Item                                 | Effort | Impact               |
| -------- | ------------------------------------ | ------ | -------------------- |
| **P0**   | Enforce prod key requirement         | 1h     | Critical security    |
| **P0**   | E2E test harness for hero helpers    | 2d     | Confidence           |
| **P0**   | Go type generation from Zod          | 1d     | Contract safety      |
| **P1**   | OpenTelemetry setup (API + Temporal) | 2d     | Observability        |
| **P1**   | Align timeout hierarchy in Temporal  | 2h     | Reliability          |
| **P1**   | Implement ledger refund method       | 4h     | Feature completeness |
| **P2**   | Key rotation strategy                | 1d     | Operations           |
| **P2**   | mTLS between services                | 2d     | Security hardening   |
| **P2**   | Workflow search attributes           | 2h     | Operations           |

---

## Changelog

| Date     | Change                             |
| -------- | ---------------------------------- |
| Dec 2025 | Initial deep-dive document created |
| Mar 2026 | Added §6 Universal Model Adapter & Live Cost Stream architecture, gaps, and recommendations |
