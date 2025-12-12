# Technical Deep-Dive: Critical Architectural Areas

Status: Active  
Owner: Platform / Engineering  
Created: December 2025

This document provides an in-depth analysis of the five most critical architectural subsystems in AgentCommons, with specific recommendations for hardening, scalability, and long-term maintainability.

---

## Table of Contents

1. [Temporal Workflow Orchestration](#1-temporal-workflow-orchestration)
2. [Ledger & Double-Entry Accounting](#2-ledger--double-entry-accounting)
3. [Run Token & Security Model](#3-run-token--security-model)
4. [Host Agent & Tool Proxy Architecture](#4-host-agent--tool-proxy-architecture)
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

**Issue:** The workflow and activities don't propagate OpenTelemetry trace context. This breaks distributed tracing across API → Temporal → Host Agent.

**Location:** `apps/temporal-worker/src/activities/run.ts`

**Current:**

```typescript
const response = await fetch(url, {
  headers: {
    'content-type': 'application/json',
    'x-ac-run-id': input.runId,
    'x-ac-run-token': input.runToken,
  },
  // ...
});
```

**Recommended:**

```typescript
import { propagation, context, trace } from '@opentelemetry/api';

// In dispatchRun activity:
const headers: Record<string, string> = {
  'content-type': 'application/json',
  'x-ac-run-id': input.runId,
  'x-ac-run-token': input.runToken,
};

// Inject trace context into outbound headers
propagation.inject(context.active(), headers);

const response = await fetch(url, { headers /* ... */ });
```

#### Gap 1.2: No Workflow Search Attributes

**Issue:** Workflows can't be efficiently queried by `tenant_id`, `helper_id`, or `surface` in Temporal UI or programmatically.

**Recommended Fix:**

```typescript
// In runOrchestratorWorkflow:
import { upsertSearchAttributes } from '@temporalio/workflow';

export async function runOrchestratorWorkflow(input: RunWorkflowInput): Promise<RunWorkflowResult> {
  // Set searchable attributes for operational visibility
  upsertSearchAttributes({
    TenantId: [input.tenantId],
    HelperId: [input.helperId],
    Surface: [input.surface],
    RunId: [input.runId],
  });

  // ... rest of workflow
}
```

Requires adding custom search attributes to Temporal server configuration.

#### Gap 1.3: Missing Timeout Enforcement at Workflow Level

**Issue:** The workflow doesn't set an overall execution timeout. A stuck workflow could run indefinitely.

**Recommended Fix:**

In the Temporal client that starts workflows (`apps/api/src/modules/runs/temporal.client.ts`):

```typescript
await workflowClient.start(runOrchestratorWorkflow, {
  taskQueue: RUNS_TASK_QUEUE,
  workflowId: `run:${runId}`,
  args: [workflowInput],
  // Add overall timeout
  workflowRunTimeout: '10m', // Max time for a single run attempt
  workflowExecutionTimeout: '30m', // Max time including retries
});
```

#### Gap 1.4: Activity Timeout Hierarchy Mismatch

**Issue:** `startToCloseTimeout: '2m'` for dispatch, but `heartbeatTimeout: '30s'` and `HOST_AGENT_TIMEOUT_MS: 45000`. If the host agent takes 60s, the heartbeat will timeout before the HTTP response.

**Recommendation:** Align timeouts:

```typescript
const dispatchActivities = proxyActivities<Pick<RunActivities, 'dispatchRun'>>({
  startToCloseTimeout: '3m', // Allow for host + network latency
  heartbeatTimeout: '60s', // Must be > HOST_AGENT_TIMEOUT_MS
  retry: {
    /* ... */
  },
});
```

And update the activity heartbeat interval:

```typescript
const HEARTBEAT_INTERVAL_MS = 15_000; // 15 seconds (4 heartbeats before 60s timeout)
```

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
  "iss": "ac.control-plane",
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

## 4. Host Agent & Tool Proxy Architecture

### Current Implementation Analysis

#### Host Agent (`apps/host-agent/main.go`)

**Responsibilities:**

1. Verify Run Token via JWKS
2. Validate request matches token claims
3. Enforce budget/duration limits
4. Invoke n8n webhook
5. Build and register receipt

**Security Checks:**

| Check                | Location                              | Assessment                |
| -------------------- | ------------------------------------- | ------------------------- |
| Token signature      | `verifyRunToken()`                    | ✅ Via JWKS               |
| Token expiry         | JWT `exp` claim                       | ✅ Automatic via `jwt-go` |
| Run ID match         | `claims.Subject != runID`             | ✅ Explicit check         |
| Install/Helper match | `claims.InstallID`, `claims.HelperID` | ✅ Explicit check         |
| Surface match        | `claims.Surface != request.Surface`   | ✅ Explicit check         |
| Currency match       | `claims.Currency != request.Currency` | ✅ Explicit check         |
| Budget enforcement   | `priceMinor > claims.MaxBudgetMinor`  | ✅ Returns 403            |
| Domain allow-list    | `isDomainAllowed()`                   | ✅ Checks webhook URL     |

#### Tool Proxies

**HTTP Proxy (`apps/proxies/http-proxy/src/index.js`):**

- Verifies Run Token
- Enforces `allow_domains` from claims
- Requires HTTPS (unless `ALLOW_INSECURE_HTTP=true`)
- Strips internal headers (`x-ac-*`)
- Respects `max_duration_ms` timeout
- Rate-limited (120/min)

**Slack Proxy (`apps/proxies/slack-proxy/src/index.js`):**

- Verifies Run Token
- Requires `slack` in `allow_connectors`
- Validates target is Slack domain
- Strips internal headers
- Rate-limited (60/min)

### Identified Gaps

#### Gap 4.1: Host Agent Types Not Generated from Schemas

**Critical Issue:** The Go `RunTokenClaims` struct is manually defined and could drift from `@ac/schemas`.

**Current (`main.go`):**

```go
type RunTokenClaims struct {
  HelperID          string   `json:"helper_id"`
  Version           string   `json:"version"`
  // ... manually maintained
}
```

**Recommended Solution:**

1. Export JSON Schema from Zod:

```typescript
// packages/schemas/scripts/export-json-schema.ts
import { zodToJsonSchema } from 'zod-to-json-schema';
import { RunTokenSchema } from '../src';
import { writeFileSync } from 'fs';

const schema = zodToJsonSchema(RunTokenSchema, 'RunTokenClaims');
writeFileSync('dist/run-token.schema.json', JSON.stringify(schema, null, 2));
```

2. Generate Go types from JSON Schema:

```bash
# In packages/schemas
pnpm run export:json-schema

# In apps/host-agent
go generate ./...
```

3. Add Go generate directive:

```go
//go:generate go run github.com/atombender/go-jsonschema@latest \
//  -p contracts \
//  -o pkg/contracts/run_token.go \
//  ../../packages/schemas/dist/run-token.schema.json
```

4. Add CI check:

```yaml
- name: Validate Go Types Match Schemas
  run: |
    pnpm --filter @ac/schemas export:json-schema
    cd apps/host-agent && go generate ./...
    git diff --exit-code pkg/contracts/
```

#### Gap 4.2: Missing mTLS Between Services

**Issue:** Host Agent and proxies communicate with API over plain HTTP with only bearer tokens.

**Recommendation:** For production, implement mTLS:

1. Each service gets a client certificate signed by internal CA
2. API validates client certificates on internal endpoints
3. Host Agent presents certificate when calling API

This prevents a compromised proxy from impersonating the host agent.

#### Gap 4.3: No Host Agent Health Probes

**Issue:** Host Agent exposes `/health` but doesn't check dependencies (JWKS availability, n8n reachability).

**Recommended Enhancement:**

```go
r.GET("/health/live", func(c *gin.Context) {
  c.JSON(http.StatusOK, gin.H{"status": "alive"})
})

r.GET("/health/ready", func(c *gin.Context) {
  // Check JWKS
  ctx, cancel := context.WithTimeout(c.Request.Context(), 2*time.Second)
  defer cancel()
  if _, err := jwks.getKey(ctx, "any"); err != nil && !strings.Contains(err.Error(), "not found") {
    c.JSON(http.StatusServiceUnavailable, gin.H{"status": "jwks_unavailable"})
    return
  }

  // Check n8n (optional, with circuit breaker)
  c.JSON(http.StatusOK, gin.H{"status": "ready"})
})
```

#### Gap 4.4: Proxy Doesn't Log Run Context

**Issue:** HTTP Proxy logs requests but doesn't include `run_id`, `tenant_id`, `helper_id` for correlation.

**Recommended Fix:**

```javascript
app.post('/invoke', async (request, reply) => {
  const runId = request.headers['x-ac-run-id'];
  const childLogger = request.log.child({
    runId,
    tenantId: tokenClaims?.tenant_id,
    helperId: tokenClaims?.helper_id,
  });

  childLogger.info({ url: request.body.url }, 'Proxy request started');
  // ...
  childLogger.info({ status: result.status }, 'Proxy request completed');
});
```

---

## 5. Observability Strategy

### Current State

**Existing:**

- Prometheus metrics in Host Agent (`ac_host_runs_*`)
- Structured logging via `slog` (Host Agent) and Pino/Fastify (Proxies)
- Basic correlation ID via `x-ac-run-id` header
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
      [SEMRESATTRS_SERVICE_NAME]: 'ac-api',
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
      span.setAttribute('ac.run_id', request.headers['x-ac-run-id'] || '');
      span.setAttribute('ac.tenant_id', request.user?.tenantId || '');
    }

    return next.handle();
  }
}
```

#### Step 5.4: Key Metrics to Instrument

| Metric                        | Type      | Labels                           | Source     |
| ----------------------------- | --------- | -------------------------------- | ---------- |
| `ac_runs_total`               | Counter   | `status`, `surface`, `helper_id` | API        |
| `ac_run_duration_ms`          | Histogram | `surface`, `helper_id`           | Temporal   |
| `ac_ledger_postings_total`    | Counter   | `type` (charge/refund)           | API        |
| `ac_host_dispatch_latency_ms` | Histogram | `source`, `host_id`              | Host Agent |
| `ac_proxy_requests_total`     | Counter   | `proxy`, `status`                | Proxies    |
| `ac_tenant_balance_minor`     | Gauge     | `tenant_id`                      | API        |

---

## 6. Cross-Cutting Recommendations

### 6.1 Contract Codegen Pipeline

**Priority: P0**

Create a unified pipeline that generates types from `@ac/schemas`:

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
        run: pnpm --filter @ac/schemas export:json-schema

      - name: Generate Go Types
        run: |
          cd apps/host-agent
          go generate ./...

      - name: Generate API Client Types
        run: pnpm --filter @ac/api-client codegen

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
    expect(receipt.body.json.schema).toBe('ac.receipt.v1');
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




