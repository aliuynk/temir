Status: Draft  
Owner: Platform / Engineering  
Created: December 2025  
Last Updated: March 2026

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
5. **Interaction Streams (Layer 1) are operational**
   - Helpers can declare interaction points in their manifest.
   - Temporal workflows support `INTERACTION_RESPONSE_SIGNAL` for mid-run pausing and resumption.
   - Console and API surfaces can render and respond to mid-run interactions.
   - Interactions are recorded in receipts and run events.
6. **Agent Protocol (Layer 2) foundations are in place**
   - Runs support `parent_run_id`, `run_group_id`, and `run_depth` for delegation tracking.
   - Child workflow spawning with scoped tokens and budget propagation.
   - Receipt chaining links parent and child receipts.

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

### Phase F (Weeks 19–22): Interaction Streams (Layer 1)

- Manifest schema:
  - `InteractionPointSchema` validated at publish time; interaction points declarative.
- Temporal workflow evolution:
  - `INTERACTION_RESPONSE_SIGNAL` handler in `runOrchestratorWorkflow`.
  - `awaiting_interaction` status transition with event emission.
  - Timeout enforcement per interaction point (configurable default action).
- API surface:
  - `POST /v1/runs/:id/interactions/:interactionId` — submit interaction response.
  - `GET /v1/runs/:id/interaction` — get active interaction for a run.
  - `GET /v1/interactions?tenantId=xxx&status=pending` — tenant-wide pending interactions.
- WebSocket channel (parallel to existing SSE):
  - Bidirectional streaming for real-time interaction request/response.
  - SSE remains for backward compatibility.
- Database:
  - `run_interactions` table for interaction tracking and audit.
- Console UI:
  - Inline interaction form in run detail view.
  - Pending interactions inbox.
- Receipt integration:
  - Interaction steps recorded in receipt `steps[]`.

### Phase G (Weeks 22–24+): Agent Protocol (Layer 2) — Foundations

- Database:
  - Add `parent_run_id`, `run_group_id`, `run_depth` to `runs` table.
  - Add `agent_negotiations` table.
- Temporal:
  - Child workflow spawning with `AgentRunWorkflowInput`.
  - Budget propagation and remaining-budget tracking.
  - Delegation policy validation against manifest + tenant policy.
- Run Token:
  - Scoped child token minting (derived from parent, never expanded).
- Receipts:
  - `delegation` section in receipt with child run/receipt references.
- API:
  - `GET /v1/run-groups/:runGroupId` — execution tree view.
  - Agent discovery endpoint (within allow-lists).
- Console UI:
  - Execution tree visualization in run group view.

**Note:** Phase G extends into H2 for negotiation protocol, memory (Layer 3), and advanced delegation patterns. Phases F and G are sequenced after Phase E to ensure trust and billing correctness are stable before adding agent autonomy.

**H2 follow-on:** We are intentionally staying helper-first and are not pursuing a separate Apps layer. If teams need custom dashboards or bespoke UX, they should build an external UI and call the Temir API.

### Vision Phases (H2 2026 → 2027): Temir AI — "One to Rule Them All"

Phases F and G above build the foundation for the long-range Temir AI vision. The following phases are sequenced after H1 and documented in detail in `docs/roadmap.md` §9 and `docs/temir-ai-vision.md`:

- **Phase 2 (H2 2026): Universal Model Adapters** — Protocol-agnostic model invocation, live cost tracking, adapter registry, manifest model fields. _Note: foundational schemas, Python adapters, and Temporal integration were built ahead of schedule in March 2026._
- **Phase 3 (H1 2027): Director Mode** — Real-time multi-model orchestration with live steering, progressive rendering, WebSocket adapters, and orchestration timeline UI.
- **Phase 4 (H1 2027): Render Engine** — Surface-adaptive output rendering (images, video, audio, 3D, composites, interactive). _Note: core renderer components and content detection built in March 2026._
- **Phase 5 (H2 2027): Open Model Marketplace** — Builder-publishable model adapters, adapter review pipeline, community adapter registry.

These phases depend on stable Layer 1–2 foundations from H1. See `docs/temir-ai-vision.md` for the strategic rationale and `docs/roadmap.md` §9 for delivery checklists.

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
- Memory & Adaptation (Layer 3) — deferred to H2 after interaction streams and agent protocol are stable.
- Agent negotiation protocol — foundations laid in H1, full negotiation in H2.

---

## Changelog

- December 2025: Initial draft created.
- February 2026: Added Phase F (Interaction Streams) and Phase G (Agent Protocol). Updated outcomes and non-goals.
- March 2026: Added Vision Phases bridge (H2 2026 → 2027) linking to roadmap §9 and temir-ai-vision.md. Noted early delivery of UMA schemas and Render Engine components.
