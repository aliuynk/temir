# Roadmap

Status: Active
Owner: Platform
Last Updated: February 2026

This document captures the current platform roadmap derived from the product spec and codebase state. It is deliberately high‑level and focused on significant capabilities rather than individual tickets.

---

## Completed ✅

| Item                         | Status  | Reference                                                                                         |
| ---------------------------- | ------- | ------------------------------------------------------------------------------------------------- |
| Tenant Isolation & RBAC      | ✅ Done | [implementation-status.md](./implementation-status.md#1-tenant-isolation--multi-tenancy)          |
| Slack Surface Integration    | ✅ Done | [slack-integration.md](./slack-integration.md)                                                    |
| SSE for Run Events           | ✅ Done | [sse-run-events.md](./sse-run-events.md)                                                          |
| Redis Pub/Sub Scaling        | ✅ Done | [sse-run-events.md](./sse-run-events.md#horizontal-scaling-redis-pubsub)                          |
| File Upload Pipeline         | ✅ Done | [file-uploads.md](./file-uploads.md)                                                              |
| Temporal Workflow Hardening  | ✅ Done | Retry policies, heartbeats, cancellation                                                          |
| CI/CD Pipeline               | ✅ Done | `.github/workflows/ci.yml`, `deploy.yml`                                                          |
| Kubernetes + Helm Deployment | ✅ Done | `infra/helm/`                                                                                     |
| Policy & Ledger Unit Tests   | ✅ Done | `policy.service.spec.ts`, `run-ledger.builder.spec.ts`                                            |
| Stripe Payment Integration   | ✅ Done | [payments.md](./payments.md)                                                                      |
| **Web UI Design System**     | ✅ Done | [design-system.md](./design-system.md) — 36 production components                                 |
| **Zustand State Management** | ✅ Done | [web-architecture.md](./web-architecture.md#5-state-management-zustand)                           |
| **App Infrastructure**       | ✅ Done | Providers, Error Boundaries, Console Layout                                                       |
| **Console Core Pages**       | ✅ Done | Dashboard, Runs list with DataTable                                                               |
| **Tenant Onboarding**        | ✅ Done | [tenant-onboarding.md](./tenant-onboarding.md) — Create, invite, switch tenants                   |
| **Team Settings UI**         | ✅ Done | Member management, invitations, role changes                                                      |
| **TanStack Query**           | ✅ Done | [web-architecture.md](./web-architecture.md#5-data-fetching-tanstack-query) — Caching, refetching |
| **Credits Top-Up**           | ✅ Done | [billing-and-credits.md](./billing-and-credits.md) — Stripe Checkout, bonus credits               |
| **Builder Earnings**         | ✅ Done | [billing-and-credits.md](./billing-and-credits.md) — Connect onboarding, dashboard                |
| **Install Pricing**          | ✅ Done | [billing-and-credits.md](./billing-and-credits.md) — Free/trial/paid modes                        |
| **Receipts UI**              | ✅ Done | Receipt listing, detail viewer with signature verification                                        |
| **Billing Page**             | ✅ Done | Balance, usage history, usage by helper                                                           |

---

## 1. Control Plane & Catalog

- ✅ Implement identity and RBAC for tenants, builders, and host operators
- ✅ Implement tenant onboarding: create tenant, invitations, accept flow
- 🔄 Extend catalog APIs beyond basic list/detail to support search, filtering, and ranking by quality score, refunds, and usage.
- 🔄 Build install flows for priority surfaces (Console, Slack, API, Notion) including budgets, secrets, and policy constraints; add Notion/Hosted/Embed later as Phase‑2 surfaces.

## 2. Run Orchestration & Surfaces

- ✅ Complete Slack integration as the first external surface
- ✅ Add streaming updates for runs (SSE) with Redis scaling
- ✅ Harden Temporal workflows with retry policies and heartbeats
- 🔄 Harden Console Runner as the primary builder surface: reliable runs, rich events/receipts, and usable run history.
- 🔄 Implement cancellation and refund flows in the run lifecycle, including status transitions and UI affordances in Console and Slack.
- 🔄 Add an MCP Gateway surface so MCP-capable AI clients can invoke installed helpers with the same receipts, billing, and guardrails.
- 🔄 Consider a “Temir AI” Slack app (chat-first assistant) that uses the MCP Gateway to select/run installed helpers for users.
- 🔄 Add “sub-runs” (parent/child runs) so helpers/apps can safely delegate work to other helpers without breaking atomic receipts.
- 🔄 Add a standard approvals flow (propose → approve → execute) for high-risk actions without pausing runs mid-flight.
- 🔄 Implement interaction streams (Layer 1) for mid-run human/agent interaction with bounded timeouts and auditable responses. See `docs/interaction-streams.md`.
- 🔄 Implement agent protocol (Layer 2) for dynamic delegation between helpers with cascading budgets and receipt chaining. See `docs/agent-protocol.md`.
- 🔄 Implement agent memory (Layer 3) for context retention across runs with feedback-driven adaptation. See `docs/agent-memory.md`.

## 3. Receipts, Ledger, and Payments

- ✅ Build receipt listing and detail UI with signature verification
- ✅ Implement credits top-up flow with Stripe Checkout and bonus credits
- ✅ Create builder earnings dashboard with Connect onboarding
- ✅ Add install-level pricing configuration (free/trial/paid modes)
- ✅ Integrate Stripe for checkout, webhooks, Connect (builder payouts), and reconciliation. See [payments.md](./payments.md) and [billing-and-credits.md](./billing-and-credits.md).
- 🔄 Finish receipt pipeline: PDF rendering, email notifications
- 🔄 Extend ledger postings to cover platform take, royalties per part/helper, and payout scheduling with idempotent reversals

## 4. Hosted Apps, Embed, and Resale (Phase 2 / Long‑Term)

- Generalize hosted apps to support full white‑label configuration: branding, themes, domains, and pricing per helper install. This is a Phase‑2 investment once Console + Slack are stable.
- Align the embed widget contract with hosted apps (subdomain/install based) and harden cross‑origin communication and security.
- Implement resale/white‑label policy enforcement, including minimum resale pricing and quotas for free runs.

## 5. Helper Sources & Tool Proxies

- Ship Level‑1 support for External HTTP and Hugging Face helpers, including builder UX, invocation semantics, and receipts mapping.
- Harden tool proxies with strict domain allow‑lists driven by manifest and run token claims.
- Introduce **per-user OAuth2 connector grants** (Actor + Connector Grant model) for connectors like GA4, enabling interactive pickers across Console/Slack/Hosted without embedding secrets in helpers.
- Ship the **Picker Registry** (Tier 1 platform pickers, Tier 2 tenant declarative compositions, Tier 3 reviewed community inclusion) to standardize dynamic inputs and scale connector pickers safely.
- Introduce additional host levels and attestation paths while keeping receipts and run tokens consistent across hosts.

## 6. Security, Guardrails, and Compliance

- Enforce data‑class–aware guardrails in run tokens and host agent execution, including redaction and egress controls.
- Implement acceptance tests, canary rollouts, and quality scoring pipelines tied to refunds, quarantines, and ranking.
- Prepare for auditability: traceable run history, deterministic ledger behavior, and verifiable receipt signatures across environments.

## 8. Agent Evolution (Three Layers)

This section tracks the three-layer evolution from static helpers to dynamic, interactive agents. See `docs/agent-interaction-protocol.md` for the architectural decision record.

### Layer 1: Interaction Streams
- 🔄 Declare interaction points in manifest (`InteractionPointSchema`)
- 🔄 Implement `INTERACTION_RESPONSE_SIGNAL` in Temporal workflows
- 🔄 Add `awaiting_interaction` run status
- 🔄 Upgrade SSE to bidirectional WebSocket channel (with SSE fallback)
- 🔄 Add interaction REST endpoints
- 🔄 Add `run_interactions` table
- 🔄 Console UI: inline interaction forms in run detail
- 🔄 Slack: interaction rendering via Block Kit
- 🔄 Receipt recording for interaction steps

### Layer 2: Agent Protocol
- 🔄 Declare agent capabilities in manifest (`AgentCapabilitiesSchema`)
- 🔄 Add `parent_run_id`, `run_group_id`, `run_depth` to runs table
- 🔄 Implement child workflow spawning in Temporal
- 🔄 Implement scoped child run token minting
- 🔄 Budget tracking and propagation across delegation tree
- 🔄 Receipt chaining (delegation section in receipts)
- 🔄 Run group API endpoints
- 🔄 Agent discovery endpoint (within allow-lists)
- 🔄 Negotiation protocol (for agents supporting it)
- 🔄 Console UI: execution tree visualization

### Layer 3: Memory & Adaptation
- 🔄 Declare memory configuration in manifest (`MemoryConfigSchema`)
- 🔄 Add `agent_memories` and `run_feedback` tables
- 🔄 Context assembly service (memories + run history)
- 🔄 Memory write activity in Temporal worker
- 🔄 Feedback API endpoints
- 🔄 Memory CRUD and export endpoints (GDPR)
- 🔄 Confidence tracking and adaptive behavior
- 🔄 Console UI: memory viewer, feedback widget
- 🔄 pgvector for semantic retrieval

## 7. Observability, Ops, and Developer Experience

- Standardize metrics, tracing, and logs across API, Temporal, host agent, proxies, and web, using OpenTelemetry and structured logging.
- Strengthen CI/CD with schema verification, test enforcement, and artifact publishing for all core services.
- Improve local and staging environments so engineers can reliably exercise complete vertical slices (including Slack, receipts, and ledger).

## 9. Temir AI Vision — "One to Rule Them All"

This section tracks the long-range vision of Temir AI as the **universal orchestrator** that can interact with any kind of AI model, tool, or helper on behalf of the user. The vision extends the current helper-centric model into a full AI director platform. See `docs/temir-ai-vision.md` for the complete strategic document.

### Phase 2: Universal Model Adapters (H2 2026)
- 🔄 Define Universal Model Adapter (UMA) interface and event protocol. See `docs/universal-model-adapter.md`.
- 🔄 Implement adapter registry and base cost tracker
- 🔄 Implement HTTP adapter (covers 80% of models — REST APIs, Hugging Face, OpenAI)
- 🔄 Implement Streaming adapter (LLMs, progressive generators — SSE/WebSocket)
- 🔄 Implement Async Job adapter (video generation, batch processing — polling/webhook)
- 🔄 Hugging Face auto-adapter (auto-configure from model card)
- 🔄 Extend manifest schema with `adapter`, `model_type`, and `capabilities` fields
- 🔄 Extend catalog API with model type and capability filtering

### Phase 3: Director Mode (H1 2027)
- 🔄 Director Mode protocol — real-time multi-model orchestration sessions. See `docs/temir-ai-vision.md §4`.
- 🔄 Live Receipt Stream — real-time cost events during orchestration. See `docs/live-receipt-stream.md`.
- 🔄 Progressive render — visual outputs build up during generation
- 🔄 Interactive steering — user redirects models mid-execution
- 🔄 Multi-model composition — multiple models producing composite output
- 🔄 WebSocket adapter for bidirectional/interactive models

### Phase 4: Render Engine (H1 2027, parallel with Phase 3)
- 🔄 Render Engine — automatic, surface-adaptive output presentation. See `docs/render-engine.md`.
- 🔄 Type detection and render mode resolution
- 🔄 Static renderers (text, image, audio, video, JSON, PDF viewers)
- 🔄 Streaming and progressive renderers
- 🔄 Interactive renderers (pan/zoom, 3D viewer, chart interaction)
- 🔄 Composite layout engine (multi-output assembly)
- 🔄 Surface-specific adapters (Slack Block Kit, API render hints, Embed sandbox)
- 🔄 Export system (PDF, SVG, CSV, ZIP)

### Phase 5: Open Model Marketplace (H2 2027)
- 🔄 Model publishing flow — register, test, publish any AI model
- 🔄 Quality scoring — automated reliability and accuracy scoring
- 🔄 Flexible pricing — per-token, per-image, per-second, per-request
- 🔄 Model versioning with rollback
- 🔄 Builder analytics — detailed usage, revenue, and feedback dashboards
