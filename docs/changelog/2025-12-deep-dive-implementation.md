# Deep-Dive Implementation Changelog — December 2025

This document summarizes the critical fixes implemented following the architectural deep-dive analysis.

---

## P0 Fixes (Critical Security)

### ✅ Enforce Production Key Requirement

**File:** `apps/api/src/modules/runs/run-token.service.ts`

**Change:** The `loadSigningKey()` method now enforces that `RUN_TOKEN_PRIVATE_KEY` must be set in production environments. This prevents accidental deployment with the development fallback key.

**Before:**

```typescript
// Would silently use dev key in production
const privateKeyPem =
  this.config.get<string>('RUN_TOKEN_PRIVATE_KEY') ?? DEFAULT_DEV_ED25519_PRIVATE_KEY;
```

**After:**

```typescript
// Throws fatal error in production if key not set
if (!privateKeyPem && isProduction) {
  throw new Error('FATAL: RUN_TOKEN_PRIVATE_KEY must be configured in production...');
}
```

---

## P1 Fixes (High Priority)

### ✅ Align Temporal Timeout Hierarchy

**Files:**

- `apps/temporal-worker/src/workflows/run.ts`
- `apps/temporal-worker/src/activities/run.ts`
- `apps/api/src/modules/runs/temporal.client.ts`

**Change:** Aligned timeouts to prevent premature cancellation:

| Component                    | Before | After | Rationale                               |
| ---------------------------- | ------ | ----- | --------------------------------------- |
| Dispatch startToCloseTimeout | 2m     | 3m    | Allow for host + network + retries      |
| Dispatch heartbeatTimeout    | 30s    | 60s   | Must exceed HOST_AGENT_TIMEOUT_MS (45s) |
| Activity heartbeat interval  | 10s    | 15s   | 4 heartbeats before 60s timeout         |
| workflowRunTimeout           | (none) | 10m   | Prevent stuck single runs               |
| workflowExecutionTimeout     | (none) | 30m   | Prevent infinitely retrying workflows   |

### ✅ Add Temporal Workflow Search Attributes

**File:** `apps/temporal-worker/src/workflows/run.ts`

**Change:** Added `upsertSearchAttributes()` with Temir-specific attributes:

```typescript
upsertSearchAttributes({
  TemirRunId: [input.runId],
  TemirTenantId: [input.tenantId],
  TemirHelperId: [input.helperId],
  TemirSurface: [input.surface],
  TemirInstallId: [input.installId],
});
```

**Script added:** `scripts/register-temporal-search-attributes.sh`

**Usage:**

```bash
make temporal-search-attrs
# Or directly:
./scripts/register-temporal-search-attributes.sh
```

### ✅ Implement Ledger Refund Method

**File:** `apps/api/src/modules/ledger/ledger.service.ts`

**New methods:**

- `recordRefund(input: RefundInput): Promise<string>` — Creates balanced double-entry refund posting
- `getAccountBalance(accountId: string)` — Calculates current account balance
- `getRefundsForRun(runId: string)` — Returns refund history for a run

**Refund flow:**

```
recordRefund({
  runId: 'run_xxx',
  tenantId: 'acme-corp',
  refundMinor: 100,
  currency: 'USD',
  reason: 'Timeout after 30s',
  refundType: 'timeout'
})
    │
    ▼
Credit: balance:tenant:acme-corp  +100  (return to tenant)
Debit:  refunds                   +100  (contra-revenue)
```

### ✅ OpenTelemetry Integration

**File:** `apps/api/src/observability/otel.ts`

**Added:**

- `startObservability()` / `shutdownObservability()` — SDK lifecycle management
- `getTracer()` — Get named tracer for custom spans
- `setRunContext()` — Add Temir-specific attributes to active span
- `injectTraceContext()` — Propagate trace context to outbound calls
- `withSpan()` — Create custom spans with automatic error handling
- `TEMIR_ATTRIBUTES` — Standardized attribute constants

**Configuration:**

```bash
OTEL_ENABLED=true
OTEL_SERVICE_NAME=temir-api
OTEL_EXPORTER_OTLP_ENDPOINT=http://localhost:4318
```

---

## Infrastructure Updates

### ✅ Contract Codegen Pipeline

**Files:**

- `packages/schemas/scripts/export-json-schema.ts`
- `packages/schemas/package.json` (new script: `export:json-schema`)

**Usage:**

```bash
make export-schemas
# Or:
pnpm --filter @temir/schemas export:json-schema
```

**Generates:** `packages/schemas/dist/json-schema/*.schema.json`

### ✅ E2E Test Harness

**Files:**

- `apps/api/test/e2e/setup.ts` — Test utilities and fixtures
- `apps/api/test/e2e/run-lifecycle.e2e-spec.ts` — E2E tests

**Usage:**

```bash
make test-e2e
# Or:
pnpm --filter @temir/api test:e2e
```

### ✅ Makefile Targets

| Target                       | Description                         |
| ---------------------------- | ----------------------------------- |
| `make test-e2e`              | Run E2E tests                       |
| `make temporal-search-attrs` | Register Temporal search attributes |
| `make export-schemas`        | Export Zod schemas to JSON Schema   |

---

## Additional Fixes (Type Safety)

### ✅ Stripe v20 API Compatibility

**Files:**

- `apps/api/src/modules/payments/types/payment.types.ts`
- `apps/api/src/modules/payments/providers/stripe.provider.ts`
- `apps/api/src/modules/payments/repositories/payments.repository.ts`

**Changes:**

- Added `defaultPaymentMethodId` to `StripeCustomer` type
- Fixed invoice subscription/tax field access for Stripe v20 API
- Updated `invoices.retrieveUpcoming` → `invoices.createPreview`
- Fixed nullability handling for portal session URLs

### ✅ Web App Type Fixes

**Files:**

- `apps/web/src/lib/tenant-utils.ts`
- `apps/web/src/hooks/use-tenant.ts`
- `apps/web/src/features/billing/hooks/use-billing-v2.ts`
- `apps/web/src/features/billing/components/spend-alerts-config.tsx`
- `apps/web/src/features/billing/components/payment-methods-card.tsx`
- `apps/web/src/features/onboarding/hooks/use-tenant-init.ts`

**Changes:**

- Fixed tenant ID extraction with proper null handling
- Renamed `SpendAlertsConfig` type → `SpendAlertsConfigType` to avoid component/type collision
- Fixed `UseUsageBreakdownParams` forward reference in query keys
- Added null guards for array access patterns

---

## Remaining Items (Not Yet Implemented)

| Priority | Item                                      | Notes                               |
| -------- | ----------------------------------------- | ----------------------------------- |
| P0       | Go type generation from JSON Schema       | Script created, codegen tooling TBD |
| P2       | Key rotation strategy                     | Design documented in deep-dive      |
| P2       | mTLS between services                     | Requires cert infrastructure        |
| P2       | Full trace propagation to Temporal worker | OTEL SDK setup for worker TBD       |

---

## Verification Checklist

Before deploying these changes:

- [ ] Set `RUN_TOKEN_PRIVATE_KEY` in staging/production secrets
- [ ] Run `make temporal-search-attrs` against Temporal cluster
- [ ] Verify OTEL collector is receiving traces (if enabled)
- [ ] Run `make test` to verify no regressions
- [ ] Run `make test-e2e` with Temporal + Postgres running

---

## References

- [Technical Deep-Dive](../technical-deep-dive.md) — Full analysis document
- [Data Contracts](../data-contracts.md) — Schema documentation
- [Observability](../observability.md) — Tracing/metrics standards
