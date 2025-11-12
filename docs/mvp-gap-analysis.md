# MVP Gap Analysis

## Snapshot

- **Vision reference:** `README.md` (v1.0 draft, 2025‑09‑21) – full product blueprint.
- **Codebase shape:** multi-app monorepo (NestJS API, Go host agent, Temporal worker, Next.js surfaces, proxies, packages) with initial scaffolding but limited business logic wired up.
- **Databases:** SQL migrations for `app_control` (tenants/helpers/installs/hosted apps) and `app_ledger` (accounts/entries). No runtime integration yet.

## Implemented Assets

- **API (`apps/api`):**
  - Global NestJS skeleton with health route, placeholder modules for catalog/identity/ledger/receipt.
  - `PolicyService` enforces price-floor minimums.
  - `RunsController` echoes requests; mocks `n8n` and `OpenAI` invocations; hard-coded run ID.
  - `InstallService`/`HostedInstallController` mint IDs and echo payload; no DB access.
  - `PaymentsService` stubs checkout/refund/webhook; no Stripe integration.
- **Temporal Worker (`apps/temporal-worker`):** connects to Temporal, single sample workflow/activity (`greet`).
- **Host Agent (`apps/host-agent`):** Gin server with `/health` only.
- **Slack Proxy (`apps/proxies/slack-proxy`):** Fastify pass-through with rate limit; expects `x-slack-url`; no Run Token validation.
- **Web (`apps/web`):** Next.js pages for marketplace home, hosted app shell, embed shell; static copy only.
- **Packages:** Placeholder SDK/config/receipt/types/UI packages exporting stubs.
- **Infra:** Dockerfiles, docker-compose skeleton, Helm/Terraform placeholders, Kong gateway config.

## Major Gaps vs. Specification

- **Control Plane Services**
  - Missing persistence layer accessors/repositories for tenants, helpers, installs, manifests.
  - No catalog APIs (search, helper detail, manifests).
  - No identity, RBAC, or policy storage beyond price floors.
  - No install surface handling (Slack OAuth, budgets, secrets).
- **Run Orchestration & Temporal**
  - No orchestration workflow matching README flow (run token minting, retries, host dispatch).
  - Activities for receipt generation, ledger posting, refunds absent.
- **Host Runtime**
  - Host agent lacks execution sandbox integration, Tool Proxy validation, receipt signing pipeline.
  - No BYOH registration/heartbeat flows.
- **Receipts**
  - No schema implementation, signing (Ed25519), storage (S3), or PDF rendering.
  - API lacks endpoints to fetch receipts (`/v1/receipts`, `/v1/runs/{id}` expected payload).
- **Ledger & Payouts**
  - Ledger service empty; no double-entry enforcement, Stripe Connect payouts, or refund reversals.
  - No link between runs and ledger entries.
- **Payments**
  - Checkout/Refund endpoints are placeholders; no Stripe session creation, webhook signature validation, or ledger coordination.
- **Marketplace & Surfaces**
  - Marketplace UI lacks helper cards, install flows, budgets, receipts viewer.
  - Hosted app form is static; no manifest-driven form generation or run submission.
  - Embed/APIs not yet implemented beyond placeholder page.
  - Slack bot/proxy lacks command handling, install handshake, or result posting.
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




