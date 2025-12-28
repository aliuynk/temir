# Roadmap

Status: Active
Owner: Platform
Last Updated: December 2025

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

## 7. Observability, Ops, and Developer Experience

- Standardize metrics, tracing, and logs across API, Temporal, host agent, proxies, and web, using OpenTelemetry and structured logging.
- Strengthen CI/CD with schema verification, test enforcement, and artifact publishing for all core services.
- Improve local and staging environments so engineers can reliably exercise complete vertical slices (including Slack, receipts, and ledger).

## 8. Declarative Apps Layer (Platform‑Rendered Apps)

- Define the declarative App contract (`temir.app.v1`) and build a platform-rendered runtime so Temir can serve Shopify/Slack-style “apps” without allowing arbitrary builder UI code. See `docs/declarative-apps.md`.
- Implement app publishing (versions, validation, promotion gates) as a first-class builder workflow aligned with helper publishing (draft → publish → deprecate → rollback).
- Add tenant installs for apps (version pinning, entitlements, per-install config) and connect app actions to helper installs/runs with consistent receipts and billing.
- Extend surfaces incrementally: Console apps first, then Hosted/Embed, then Slack (only after the Console runtime is stable and observable).
