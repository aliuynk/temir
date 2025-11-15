# Ops & DevEx Readiness (MVP)

## Local Environment

- **docker-compose targets:**
  - `postgres-control` & `postgres-ledger` (single cluster with two DBs).
  - `temporal` (temporal + temporal-admin-tools).
  - `minio` (receipt storage).
  - `redis` (optional for rate limiting).
  - `n8n-mock` (simple webhook echo server for local runs).
- **Bootstrap script:**
  - Apply migrations (`db/migrate.sh`).
  - Seed tenant/helper/install with sample manifest + n8n URL.
  - Run `make seed-console` after Postgres is online to populate the Console demo helper.
  - Register platform host agent keypair.
- **Environment variables:** managed via `.env` files per service; check into repo with template `.env.example`.

## Continuous Integration

- **Lint & Typecheck:** `pnpm lint` (ESLint), `pnpm typecheck` (TS project references), `golangci-lint` for Go.
- **Tests:** placeholder `pnpm test` per package; integrate Temporal workflow unit tests (Jest) and Go unit tests.
- **Migrations:** ensure SQL migrations run in CI against temp Postgres (verify schema).
- **Builds:** `pnpm turbo run build --filter=api`, `go build` for host agent, `pnpm turbo run build --filter=temporal-worker`, Next.js static build for web.
- **Artifact Publishing:** store Docker images (API, host-agent, slack-proxy, temporal-worker) tagged per commit.

## Observability

- **Logging:** standardize on structured logs (pino for Node, zap/slog for Go). Configure log sinks via env.
- **Metrics:** instrument key components with OpenTelemetry:
  - API: request duration, run start/finish counters, policy rejects.
  - Host Agent: run duration, n8n latency, receipt signing success.
  - Temporal: workflow metrics (Temporal already exposes; ensure Prometheus scraping).
- **Tracing:** enable OTEL exporters with Temporal + API instrumentation to trace run_id end-to-end.
- **Alerting (future):** define baseline alerts (receipt failures, ledger write errors, Temporal activity retries > threshold).

## Secrets Management

- For local dev: `.env.local` + docker-compose environment files.
- For prod: integrate with Vault (per README); short-term allow AWS SSM/Secrets Manager placeholders.
- Document required secrets: Slack signing secret, Slack bot token, Temporal mTLS creds, Postgres DSNs, MinIO keys, Ed25519 keypaths, Stripe keys.

## Deployment Scaffold

- **Helm chart (`infra/helm`):**
  - Populate values for API, host agent, temporal worker deployments.
  - Configure ConfigMaps/Secrets for env variables.
- **Terraform (`infra/terraform`):**
  - Define base infra modules (Postgres, Redis, S3 bucket, Temporal on K8s or Cloud service).
  - Provide `locals` for environment names (dev, staging).

## Operational Runbook (initial)

- Start/stop commands for each service (API, host agent, temporal worker, slack proxy).
- Receipt verification procedure (fetch JSON, verify signature using CLI tool).
- Ledger inspection query templates for finance.
- On-call quick checks: Postgres health, Temporal workflow backlog, MinIO receipt availability.
