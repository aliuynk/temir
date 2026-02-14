# Deployment: GitHub Actions CD

This repository includes a production deployment workflow in `.github/workflows/deploy.yml`.

## Design goals

- **Simple operator experience**: manual “click to deploy” via workflow dispatch.
- **Production security**: no public Kubernetes API exposure; no kubeconfig stored in GitHub for production.
- **Repeatable**: build, migrate, deploy, verify are automated.

## How it works

### Jobs

- `build-images`: builds and pushes service images to GHCR (`ghcr.io/<owner>/temir-*`).
- `migrate`: runs Flyway migrations against managed Postgres.
- `deploy-production`: deploys Helm to the production cluster using a **self-hosted runner** labeled `temir-k3s`.
- `deploy-staging` (optional): deploys Helm to a staging cluster using a GitHub-hosted runner + `KUBECONFIG` secret.
- `verify`: health-checks `API_URL` and `WEB_URL`, then sends Slack notifications (optional).

### Why a self-hosted runner for production?

The runner executes `kubectl` and `helm` from inside the cluster node, using local kubeconfig (`$HOME/.kube/config`).
This avoids:

- exposing `6443/tcp` to the public internet
- distributing kubeconfig outside the server

## Required GitHub configuration

Create a GitHub Environment named `production` and configure:

**Environment variables**

- `NEXT_PUBLIC_API_BASE_URL`
- `NEXT_PUBLIC_ROOT_DOMAIN`
- `NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY`
- `NEXT_PUBLIC_SENTRY_DSN` (optional)
- `API_URL`
- `WEB_URL`

**Environment secrets**

- `CONTROL_DB_URL`
- `LEDGER_DB_URL`
- `SLACK_WEBHOOK_URL` (optional)

### Repository secrets (CI Docker publish)

The CI workflow (`.github/workflows/ci.yml`) also builds and pushes selected images on `main`/`develop`.
If your repo is under an organization and package creation with `GITHUB_TOKEN` is blocked, set:

- `GHCR_USERNAME` — account with permission to publish org packages
- `GHCR_TOKEN` — PAT for that account with `write:packages` (and repo access if private)

CI uses these secrets when present and falls back to `github.actor` + `GITHUB_TOKEN` otherwise.

Notes for Supabase:

- Prefer the **Session pooler** endpoint for the DB URLs (IPv4 + pgBouncer).
- Include `?sslmode=require` so Flyway (JDBC) negotiates TLS.
- The Node services (API/worker) use `*_DB_SSL*` envs to control TLS verification; see `env.production.example`.

Staging is optional and typically uses a separate cluster. If you want it:

- create a `staging` environment and configure the same variables/secrets
- add `KUBECONFIG` (base64 kubeconfig) to the `staging` environment secrets

## Production runner setup

1. Create a self-hosted runner on the K3s node:
   - Repo → Settings → Actions → Runners → New self-hosted runner
2. Add the label `temir-k3s`.
3. Ensure the runner user has a kubeconfig at `$HOME/.kube/config` that can access the cluster.

## Running a deployment

- GitHub → Actions → Deploy → Run workflow → `environment: production`

## Troubleshooting

- If `deploy-production` fails with “Missing kubeconfig”, confirm `$HOME/.kube/config` on the runner user.
- If pods can’t pull images, configure GHCR auth (`global.imagePullSecrets`) and create `ghcr-pull-secret` in the namespace.
- If `verify` fails, confirm `API_URL` and `WEB_URL` are set and reachable over HTTPS.
