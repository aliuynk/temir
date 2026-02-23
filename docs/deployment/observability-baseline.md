# Observability Baseline (Production)

This runbook installs and validates baseline observability:

- Sentry (errors + performance)
- OpenTelemetry Collector (OTLP ingest)
- Tempo (trace storage)
- Grafana (trace exploration + run correlation)
- Prometheus + Alertmanager (metrics + SLO alerts)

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

## 4) Install Prometheus + Alertmanager (metrics + alerting)

This adds a metrics backend and alerting control plane while reusing the existing Grafana.

Install `kube-prometheus-stack` (Grafana disabled in this chart):

```bash
helm repo add prometheus-community https://prometheus-community.github.io/helm-charts
helm repo update

kubectl create namespace observability --dry-run=client -o yaml | kubectl apply -f -

helm upgrade --install temir-kps prometheus-community/kube-prometheus-stack \
  --namespace observability \
  --values infra/observability/kube-prometheus-stack-values.yaml
```

Then deploy the platform chart with Prometheus Operator integration enabled (already set in `infra/helm/values-production.yaml`):

- `observability.prometheusOperator.enabled: true`
- `observability.serviceMonitor.enabled: true`
- `observability.prometheusRule.enabled: true`

This creates:

- `ServiceMonitor` for API `/metrics`
- `PrometheusRule` with API + L2 execution health alerts

## 5) Configure Sentry DSN

Required secrets:

- `temir-api-secrets` or `temir-external-secrets`: `SENTRY_DSN`
- `temir-temporal-worker-secrets`: `SENTRY_DSN`
- `temir-web-secrets`: `SENTRY_DSN` (server side)
- Web client DSN at build time:
  - `NEXT_PUBLIC_SENTRY_DSN` (preferred), or
  - `SENTRY_DSN` fallback in workflow secret

## 6) Validate runtime

```bash
kubectl -n temir-production logs deploy/temir-platform-api --since=30m | grep -E "OpenTelemetry|Sentry"
kubectl -n temir-production logs deploy/temir-platform-temporal-worker --since=30m | grep -E "OpenTelemetry|Sentry|OTEL"
kubectl -n observability get pods
kubectl -n temir-production get servicemonitor,prometheusrule
```

If you exposed Grafana via host, open:

- `https://grafana.temir.ai`

Private fallback (no public ingress):

```bash
kubectl -n observability get secret observability-grafana -o jsonpath='{.data.admin-password}' | base64 -d && echo
kubectl -n observability port-forward svc/observability-grafana 3001:80
```

Then open `http://localhost:3001`.

Verify Prometheus target + rule load:

```bash
kubectl -n observability get pods | grep prometheus
kubectl -n temir-production get prometheusrule
kubectl -n temir-production get servicemonitor
```

Optional port-forward checks:

```bash
kubectl -n observability port-forward svc/temir-kps-kube-prometheus-prometheus 9090:9090
kubectl -n observability port-forward svc/temir-kps-kube-prometheus-alertmanager 9093:9093
```

Open:

- `http://localhost:9090` (Prometheus)
- `http://localhost:9093` (Alertmanager)

## 7) Day-to-day usage flow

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

For metrics/SLOs:

1. In Grafana, add Prometheus datasource pointing to `http://temir-kps-kube-prometheus-prometheus.observability.svc:9090`.
2. Create dashboards from:
   - `temir_api_http_requests_total`
   - `temir_api_http_request_duration_seconds`
   - `temir_run_terminal_total`
   - `temir_run_terminal_duration_seconds`
   - `temir_host_controller_job_terminal_total`

Quick env check:

```bash
kubectl -n temir-production exec deploy/temir-platform-api -- env | egrep 'SENTRY_|OTEL_'
kubectl -n temir-production exec deploy/temir-platform-temporal-worker -- env | egrep 'SENTRY_|OTEL_'
```
