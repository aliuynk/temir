# MVP Gap Analysis (Archived)

Status: Archived
Owner: Platform
Original: `docs/mvp-gap-analysis.md`

> This document captured a snapshot of the platform around the initial MVP phase. It is retained for historical context only and is not kept in sync with the current codebase or product scope.

## Snapshot

- **Vision reference:** `README.md` (v1.0 draft, 2025‑09‑21) – full product blueprint.
- **Codebase shape:** multi-app monorepo (NestJS API, Go host agent, Temporal worker, Next.js surfaces, proxies, packages) with working run pipeline and shared run engine on web (Console + Hosted/Embed).
- **Databases:** SQL migrations for `app_control` (tenants/helpers/installs/hosted apps) and `app_ledger` (accounts/entries). Ledger postings and receipts are exercised in the run path.

## Implemented Assets

- **API (`apps/api`):**
  - Global NestJS skeleton with health route, catalog/identity/ledger/receipt modules wired.
  - `PolicyService` enforces price-floor minimums.
  - `RunsController` persists runs, mints Run Tokens, triggers Temporal, appends events, stores outputs/receipts, and writes basic ledger postings.
  - `InstallService`/`HostedInstallController` backed by Postgres (`app_control` schema) via Kysely repositories.
  - `PaymentsService` stubs checkout/refund/webhook; no Stripe integration.
- **Temporal Worker (`apps/temporal-worker`):** dispatches real runs via host agent, retries transient errors, posts status transitions.
- **Host Agent (`apps/host-agent`):**
  - Go-based runtime for executing helpers.
  - **Secured:** strictly typed via OpenAPI-generated code; enforces JWT Run Token verification (HS256).
  - Invokes n8n webhooks and registers signed receipts.
- **Slack Proxy (`apps/proxies/slack-proxy`):** Fastify pass-through with rate limit; expects `x-slack-url`; no Run Token validation.
- **Web (`apps/web`):** Next.js surfaces for marketplace, console, hosted, embed; manifest-driven forms and outputs; shared run engine across surfaces; marketplace aligned with catalog-backed helper shape.
- **Packages:** Types and schemas shared across services; UI kit in `@temir/ui`; API client manually typed (generation planned).
- **Infra:** Dockerfiles, docker-compose skeleton, Helm/Terraform placeholders, Kong gateway config.

## Major Gaps vs. Specification

- **Control Plane Services**
  - No catalog APIs (search, helper detail, manifests).
  - No identity, RBAC, or policy storage beyond price floors.
  - No install surface handling (Slack OAuth, budgets, secrets).
- **Run Orchestration & Temporal**
  - Console/Hosted/Embed runs flow end-to-end; Slack/Notion entry points plus refund/cancellation flows are still missing.
  - Activities for refunds, hosted dispatch variants, and builder-host selection remain TODO.
- **Host Runtime**
  - Host agent now calls n8n and registers receipts.
  - Missing: Tool Proxy allow-lists, signed receipts (signature generation), and BYOH heartbeat flows.
- **Receipts**
  - JSON receipts are stored via the internal API.
  - Missing: S3/PDF rendering, and builder-facing receipt exports.
- **Ledger & Payouts**
  - Basic double-entry postings exist for successful runs.
  - Missing: payout scheduling, Stripe Connect integration, and refund reversals.
- **Payments**
  - Checkout/Refund endpoints are placeholders; no Stripe session creation, webhook signature validation, or ledger coordination.
- **Marketplace & Surfaces**
  - Marketplace UI is manifest-backed but lacks install flows, budgets, and receipts viewer.
  - Hosted/Embed run helpers via manifest-driven forms; pricing/resale flows and branding/theme orchestration remain gaps.
  - Slack bot/proxy lacks command handling, install handshake, or result posting.
- **Helper sources**
  - Only n8n/OpenAI placeholders exist; External HTTP Level-1, Hugging Face models, and native/container helpers are spec’d but have no builder UX, invocation service, or receipt mapping yet.
- **Security & Guardrails**
  - Network allow-lists, secrets management.
  - No acceptance tests/canary pipeline.
- **Observability & Operations**
  - Logging only via `nestjs-pino`; no metrics/tracing.
  - No CI/CD automation described; terraform/helm templates empty.

## Immediate Focus Areas (Historical)

1. **Payments & Ledger Integration:** Connect `PaymentsService` to `LedgerService` to track financial state (even with simulated provider).
2. **Receipt Signatures:** Implement cryptographic signing of receipts in Host Agent.
3. **Run Orchestration:** Implement first run orchestration path (Slack → Temporal → Host Agent → Receipt/Ledger stub).
4. **Hosted App Testing:** Equip hosted app/CLI entry point to trigger the MVP helper for end-to-end testing.
