Status: Draft  
Owner: Platform / Engineering  
Created: December 2025  
Last Updated: December 2025

# Engineering Implementation Plan — 2026 H1

This document defines the **engineering execution plan for the next 6 months** (Jan–Jun 2026).
It translates the product spec (`README.md`) and roadmap (`docs/roadmap.md`) into an implementable,
sequenced plan with clear quality gates.

The plan assumes the platform differentiates on:
**trust (receipts), monetization (ledger + payouts), and multi-surface distribution**.

---

## 1) H1 Outcomes (what “done” means)

By end of H1 2026:

1. **Receipts are cryptographically verifiable end-to-end**
   - Public receipt JWKS distribution exists.
   - UI shows accurate states: unsigned / signed / verified / invalid.
   - Verification checks that the signed payload matches the stored receipt JSON.
2. **Refunds are first-class and deterministic**
   - Refund is a reversible accounting operation (ledger reversal from source-of-truth postings).
   - Idempotent refund records and clear run status transitions (`succeeded → refunded`).
3. **Console Runner is the “golden path” for builders**
   - Reliable runs, rich timelines, receipts, and re-run flows.
   - Clear policies and budgets surfaced at run time.
4. **Operational readiness**
   - Tracing/logging correlation across API ↔ Temporal ↔ execution plane.
   - CI enforces schema / contract drift prevention (OpenAPI, DB migrations, type checks).

---

## 2) Sequencing (phased delivery)

### Phase A (Weeks 1–4): Trust and contract hardening

- Receipt signature verification:
  - Public JWKS endpoint for receipt verification.
  - Server-side verification in receipt APIs; UI consumes verification status.
- Contract alignment:
  - Ensure OpenAPI matches actual responses (especially receipts list vs run receipt previews).
  - Enforce contract generation workflows (`@temir/api-client` regeneration in CI when spec changes).
- Security baselines:
  - Fail-fast for production secrets (no dev fallbacks in prod for internal tokens and signing keys).

### Phase B (Weeks 5–8): Refunds and financial correctness

- Refund lifecycle:
  - Refund records in control DB, idempotency keys, and run event emission.
  - Ledger reversal derived from original postings, not synthetic “refund buckets”.
- Billing UX alignment:
  - Console UI: refund request + status, run timeline updates, receipt linkage.
  - Auditability: refund reason + actor attribution persisted.

### Phase C (Weeks 9–12): Console Runner reliability & DX

- Runner UX:
  - Stable polling + SSE fallbacks, better error normalization, retry/resume affordances.
  - Promote run → acceptance test (if already in roadmap).
- Builder ergonomics:
  - Runtime configuration flows and clearer diagnostics (surface-specific).

### Phase D (Weeks 13–18): Execution plane scale + policy enforcement

- Execution plane:
  - L2 platform execution hardening (quotas, cleanup, cost accounting, error propagation).
  - Foundations for L3 (attestation contract, host registry, routing constraints).
- Policy enforcement:
  - Guardrails enforced consistently: domain allow-lists, connector grants, budgets.

### Phase E (Weeks 19–24): Multi-surface expansion (only if Phase A–D are stable)

- Add next surface(s) only after trust + billing correctness is stable:
  - Notion surface (if prioritized) or Hosted/Embed hardening depending on roadmap.

**H2 follow-on:** The platform-rendered declarative Apps layer is a major expansion and is intentionally deferred until the above foundations are stable. See `docs/engineering-implementation-plan-2026H2.md`.

---

## 3) Quality Gates (non-negotiable)

Every merged capability must meet:

- **Security**
  - No production fallbacks for secrets/keys; explicit failure on misconfig.
  - Tenant isolation enforced on all tenant-bound resources (runs, receipts, refunds).
- **Correctness**
  - Ledger postings are balanced and idempotent; refunds reverse posted entries.
  - Receipt verification matches signed payload ↔ stored payload.
- **Observability**
  - Correlation fields: `run_id`, `tenant_id`, `install_id`, `helper_id`, `surface`, `host_id`, `trace_id`.
  - Spans/metrics for run lifecycle stages.
- **CI**
  - Typecheck + lint + tests mandatory.
  - DB migrations validated from canonical migration directories.

---

## 4) Explicit Non-Goals (H1)

- A full workflow editor or general DAG builder (out of scope per `docs/product-principles.md`).
- Tail-based sampling or advanced OTEL collector features beyond baseline visibility.

---

## Changelog

- December 2025: Initial draft created.
