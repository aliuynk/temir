# Ops & DevEx Readiness (MVP) — Archived

Status: Archived
Owner: Platform
Original: `docs/mvp-ops-readiness.md`

> This document captured an initial view of operational and developer experience readiness around the MVP. It is retained for historical purposes and should not be treated as a current runbook.

## Local Environment (Historical)

- `docker-compose` services for Postgres, Temporal, MinIO, Redis, n8n-mock, and host agent.
- Bootstrap steps for applying migrations, seeding demo data, and registering host agent keypairs.

## Continuous Integration (Historical)

- Lint and typecheck commands (`pnpm lint`, `pnpm typecheck`, `golangci-lint`).
- Placeholder test runs for API, web, Temporal worker, and host agent.
- Migration checks against a temporary Postgres instance.
- Build steps for API, Temporal worker, host agent, and web.

## Observability & Secrets (Historical)

- Logging guidance based on structured logs for Node and Go services.
- Early metrics and tracing considerations around run health and host agent performance.
- Secrets management assumptions using `.env` files locally and Vault/SSM in later environments.

