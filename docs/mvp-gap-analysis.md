# MVP Gap Analysis

## Snapshot

- **Vision reference:** `README.md` (v1.0 draft, 2025‑09‑21) – full product blueprint.
- **Codebase shape:** multi-app monorepo (NestJS API, Go host agent, Temporal worker, Next.js surfaces, proxies, packages) with working run pipeline and shared run engine on web (Console + Hosted/Embed).
- **Databases:** SQL migrations for `app_control` (tenants/helpers/installs/hosted apps) and `app_ledger` (accounts/entries). Ledger postings and receipts are exercised in the run path.

## Implemented Assets

- **API (`apps/api`):**
  - Global NestJS skeleton with health route, catalog/identity/ledger/receipt modules wired.
  - `PolicyService` enforces price-floor minimums.
  - `RunsController` persists runs, mints Run Tokens, triggers Temporal, appends events, stores outputs/receipts, and writes basic ledger postings.
  - `InstallService`/`HostedInstallController` mint IDs and echo payload; no DB access.
  - `PaymentsService` stubs checkout/refund/webhook; no Stripe integration.
- **Temporal Worker (`apps/temporal-worker`):** dispatches real runs via host agent, retries transient errors, posts status transitions.
- **Host Agent (`apps/host-agent`):** Receives `/runs`, invokes an n8n webhook, assembles a receipt payload, registers it via the internal API, and returns outputs to Temporal.
- **Slack Proxy (`apps/proxies/slack-proxy`):** Fastify pass-through with rate limit; expects `x-slack-url`; no Run Token validation.
- **Web (`apps/web`):** Next.js surfaces for marketplace, console, hosted, embed; manifest-driven forms and outputs; shared run engine across surfaces; marketplace aligned with catalog-backed helper shape.
- **Packages:** Types and schemas shared across services; UI kit in `@ac/ui`; API client manually typed (generation planned).
- **Infra:** Dockerfiles, docker-compose skeleton, Helm/Terraform placeholders, Kong gateway config.

## Major Gaps vs. Specification

- **Control Plane Services**
  - Missing persistence layer accessors/repositories for tenants, helpers, installs, manifests.
  - No catalog APIs (search, helper detail, manifests).
  - No identity, RBAC, or policy storage beyond price floors.
  - No install surface handling (Slack OAuth, budgets, secrets).
- **Run Orchestration & Temporal**
  - Console/Hosted/Embed runs flow end-to-end; Slack/Notion entry points plus refund/cancellation flows are still missing.
  - Activities for refunds, hosted dispatch variants, and builder-host selection remain TODO.
- **Host Runtime**
  - Host agent now calls n8n and registers receipts, yet lacks Run Token verification, Tool Proxy allow-lists, signed receipts, and BYOH heartbeat flows.
- **Receipts**
  - JSON receipts are stored via the internal API, but signatures, S3/PDF rendering, and builder-facing receipt exports are not implemented.
- **Ledger & Payouts**
  - Basic double-entry postings exist for successful runs; payout scheduling, Stripe Connect integration, and refund reversals remain gaps.
- **Payments**
  - Checkout/Refund endpoints are placeholders; no Stripe session creation, webhook signature validation, or ledger coordination.
- **Marketplace & Surfaces**
  - Marketplace UI is manifest-backed but lacks install flows, budgets, and receipts viewer.
  - Hosted/Embed run helpers via manifest-driven forms; pricing/resale flows and branding/theme orchestration remain gaps.
  - Slack bot/proxy lacks command handling, install handshake, or result posting.
- **Helper sources**
  - Only n8n/OpenAI placeholders exist; External HTTP Level-1, Hugging Face models, and native/container helpers are spec’d but have no builder UX, invocation service, or receipt mapping yet.
- **Security & Guardrails**
  - No Run Token issuance/validation, network allow-lists, secrets management.
  - No acceptance tests/canary pipeline.
- **Observability & Operations**
  - Logging only via `nestjs-pino`; no metrics/tracing.
  - No CI/CD automation described; terraform/helm templates empty.

## Immediate Focus Areas

1. Stand up minimal control-plane API backed by Postgres for tenants/helpers/installs/manifests.
2. Implement first run orchestration path (Slack → Temporal → Host Agent → Receipt/Ledger stub).
3. Deliver receipt and ledger subsystems aligned with migrations.
4. Equip hosted app/CLI entry point to trigger the MVP helper for end-to-end testing.
