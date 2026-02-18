# Deployment Scripts

This folder contains small, repeatable operational scripts intended to be used during deployment/bootstrap.

## `apply-k8s-secrets.sh`

Creates/updates the Kubernetes secrets expected by the Temir Helm chart using env files and file-backed keys.

Typical flow:

1. Create a local, **git-ignored** directory (example):
   - `./secrets/k8s/staging/`
2. Add one `.env` and/or `.files` per secret (see script help).
3. Run:
   - `bash scripts/deploy/apply-k8s-secrets.sh --namespace temir-staging --secrets-dir ./secrets/k8s/staging`

Never commit your real secrets.

Notes for production:

- **Supabase**: include `CONTROL_DB_URL` and `LEDGER_DB_URL` with `sslmode=require`.
- **Temporal Cloud**: include `TEMPORAL_ADDRESS` and `TEMPORAL_API_KEY` in `temir-temporal-worker-secrets` (optionally `TEMPORAL_TLS_CERT`/`TEMPORAL_TLS_KEY` for mTLS).
- **Internal auth**: include `INTERNAL_API_TOKEN` in `temir-api-secrets`, `temir-temporal-worker-secrets`, and `temir-proxy-secrets` (and `temir-host-agent-secrets` if host-agent is enabled).
- **Upstash**: include `REDIS_URL` in `temir-external-secrets`.
- **MCP gateway**: define `temir-mcp-gateway-secrets` (can be empty; `MCP_SHARED_SECRET` optional).

## Local K3s (k3d) + Helm workflow

These scripts provide a **production-parity Helm install loop** on a local machine. This is not the default
day-to-day development flow; use it when validating:

- Helm templates/values changes
- Ingress wiring (nginx)
- Runner isolation (taints/nodeSelectors) so Jobs cannot starve platform pods

### `k8-local-init.sh`

Generates git-ignored local artifacts:

- `.tmp/k8-local.env`
- `.tmp/helm/values-local.yaml`
- `.tmp/secrets/k8s/local/*` (inputs for `apply-k8s-secrets.sh`)

### `k8-local-up.sh`

Creates/starts a 2-node k3d cluster and installs `ingress-nginx`, then labels/taints nodes:

- system node: `temir.nodepool=system`
- runner node: `temir.nodepool=runners` + `temir.nodepool=runners:NoSchedule`

### `k8-local-deploy.sh`

Builds local images, imports into k3d, applies Secrets, and runs `helm upgrade --install`.

### `k8-local-down.sh`

Stops (or deletes) the local k3d cluster.

## Observability stack bootstrap

### `install-observability-stack.sh`

Installs baseline tracing + dashboard components in a target cluster namespace:

- `grafana/tempo`
- `open-telemetry/opentelemetry-collector`
- `grafana/grafana` (with Tempo datasource and run-correlation dashboard shell)

Example:

- `bash scripts/deploy/install-observability-stack.sh --namespace observability`

Production URL + GitHub SSO (recommended):

- `bash scripts/deploy/install-observability-stack.sh --namespace observability --grafana-host grafana.temir.ai --grafana-auth github`

For GitHub SSO, define these keys in your platform external secret (`temir-production/temir-external-secrets`):

- `GRAFANA_GITHUB_CLIENT_ID`
- `GRAFANA_GITHUB_CLIENT_SECRET`
- `GRAFANA_GITHUB_ALLOWED_ORGS`
