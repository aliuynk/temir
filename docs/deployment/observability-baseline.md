# Observability Baseline (Production)

This runbook installs and validates baseline observability:

- Sentry (errors + performance)
- OpenTelemetry Collector (OTLP ingest)
- Tempo (trace storage)
- Grafana (trace exploration + run correlation)

## 1) Install stack

From repo root:

```bash
bash scripts/deploy/install-observability-stack.sh --namespace observability
```

This installs Tempo, OTEL collector, and Grafana in-cluster.

## 2) Expose Grafana in production URL (recommended)

Use this when you want `https://grafana.temir.ai` access (instead of local port-forward).

Prerequisites:

1. DNS:
   - Add `A` record: `grafana.temir.ai` -> your ingress public IP.
2. GitHub OAuth App (developer-only access):
   - Homepage URL: `https://grafana.temir.ai`
   - Authorization callback URL: `https://grafana.temir.ai/login/github`
3. Add these keys to `temir-production/temir-external-secrets`:
   - `GRAFANA_GITHUB_CLIENT_ID`
   - `GRAFANA_GITHUB_CLIENT_SECRET`
   - `GRAFANA_GITHUB_ALLOWED_ORGS` (comma-separated GitHub org slugs)

Then apply secrets and install Grafana with URL + SSO:

```bash
bash scripts/deploy/apply-k8s-secrets.sh \
  --namespace temir-production \
  --secrets-dir "$HOME/.temir/secrets/production" \
  --only temir-external-secrets

bash scripts/deploy/install-observability-stack.sh \
  --namespace observability \
  --grafana-host grafana.temir.ai \
  --grafana-auth github \
  --platform-namespace temir-production \
  --platform-external-secret temir-external-secrets
```

Verify ingress + certificate:

```bash
kubectl -n observability get ingress
kubectl -n observability get certificate
```

## 3) Configure platform OTEL endpoint

Set in `infra/helm/values-production.yaml`:

- `OTEL_ENABLED: 'true'`
- `OTEL_EXPORTER_OTLP_ENDPOINT: 'http://temir-otel-collector.observability.svc.cluster.local:4318'`
- `OTEL_TRACE_HEADER_ALLOWLIST: 'traceparent,tracestate,baggage'`
- `OTEL_TRACE_HEADER_DENYLIST: 'authorization,proxy-authorization,cookie,set-cookie,x-api-key'`
- `OTEL_METRICS_ENABLED: 'false'` (for current trace-only baseline; enable only after a metrics backend/pipeline is deployed)
- `OTEL_METRICS_EXPORTER: 'none'` on the temporal worker (prevents OTEL SDK metrics auto-export in trace-only mode)
- `OTEL_LOGS_EXPORTER: 'none'` on the temporal worker (prevents OTEL SDK logs auto-export in trace-only mode)
- `TEMPORAL_SEARCH_ATTRIBUTES_ENABLED: 'false'` until the `Temir*` custom search attributes are registered in Temporal Cloud

For production collector values (`infra/observability/otel-collector-values.yaml`), keep only trace export to Tempo (no `debug` exporter in steady state). The OpenTelemetry Collector Helm chart merges defaults, so remove debug components with explicit `null` overrides (`debug: null`, `metrics: null`, `logs: null`). In this trace-only baseline, disable app OTEL metrics export (`OTEL_METRICS_ENABLED=false`) and force `OTEL_METRICS_EXPORTER=none` + `OTEL_LOGS_EXPORTER=none` on the worker to avoid OTLP `/v1/metrics` and `/v1/logs` 404 noise until metrics/logs pipelines are provisioned.

Deploy the platform normally after updating values.

## 4) Configure Sentry DSN

Required secrets:

- `temir-api-secrets` or `temir-external-secrets`: `SENTRY_DSN`
- `temir-temporal-worker-secrets`: `SENTRY_DSN`
- `temir-web-secrets`: `SENTRY_DSN` (server side)
- Web client DSN at build time:
  - `NEXT_PUBLIC_SENTRY_DSN` (preferred), or
  - `SENTRY_DSN` fallback in workflow secret

## 5) Validate runtime

```bash
kubectl -n temir-production logs deploy/temir-platform-api --since=30m | grep -E "OpenTelemetry|Sentry"
kubectl -n temir-production logs deploy/temir-platform-temporal-worker --since=30m | grep -E "OpenTelemetry|Sentry|OTEL"
kubectl -n observability get pods
```

If you exposed Grafana via host, open:

- `https://grafana.temir.ai`

Private fallback (no public ingress):

```bash
kubectl -n observability get secret observability-grafana -o jsonpath='{.data.admin-password}' | base64 -d && echo
kubectl -n observability port-forward svc/observability-grafana 3001:80
```

Then open `http://localhost:3001`.

## 6) Day-to-day usage flow

1. Start in Sentry:
   - filter `environment:production`
   - open the issue/transaction
   - copy tags: `run_id`, `helper_id`, `install_id`
2. Open Grafana -> Explore -> Tempo datasource.
3. Query by run:

```traceql
{ span.temir.run_id = "run_xxx" }
```

4. Query by helper + surface:

```traceql
{ span.temir.helper_id = "helper_abc" && span.temir.surface = "console" }
```

5. Inspect trace timeline to find:
   - slow spans (latency bottleneck)
   - failing spans (error location)
   - service boundary handoff (API vs worker)

Quick env check:

```bash
kubectl -n temir-production exec deploy/temir-platform-api -- env | egrep 'SENTRY_|OTEL_'
kubectl -n temir-production exec deploy/temir-platform-temporal-worker -- env | egrep 'SENTRY_|OTEL_'
```
