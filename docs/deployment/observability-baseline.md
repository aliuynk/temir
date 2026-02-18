# Observability Baseline (Production)

This runbook installs and validates the baseline stack:

- Sentry (error/perf events from API, web, worker)
- OpenTelemetry Collector (OTLP ingest)
- Tempo (trace backend)
- Grafana (Tempo datasource + run-correlation dashboard shell)

## 1) Install stack

From repo root:

```bash
bash scripts/deploy/install-observability-stack.sh --namespace observability
```

## 2) Configure platform OTEL endpoint

Set in production Helm values (`infra/helm/values-production.yaml`):

- `OTEL_ENABLED: 'true'`
- `OTEL_EXPORTER_OTLP_ENDPOINT: 'http://temir-otel-collector.observability.svc.cluster.local:4318'`

Apply via normal platform deploy pipeline (or Helm upgrade).

## 3) Configure Sentry DSN in runtime secrets

Required for full baseline:

- `temir-api-secrets` or `temir-external-secrets`: `SENTRY_DSN`
- `temir-temporal-worker-secrets`: `SENTRY_DSN`
- `temir-web-secrets`: `SENTRY_DSN` (server-side)
- Web client DSN at image build time:
  - `NEXT_PUBLIC_SENTRY_DSN` in GitHub environment variable, or
  - `SENTRY_DSN` in GitHub environment secret (workflow fallback)

## 4) Verify

```bash
kubectl -n temir-production logs deploy/temir-platform-api --since=30m | grep -E "OpenTelemetry|Sentry"
kubectl -n temir-production logs deploy/temir-platform-temporal-worker --since=30m | grep -E "OpenTelemetry|Sentry|OTEL"
kubectl -n observability get pods
```

Get Grafana admin password and open UI:

```bash
kubectl -n observability get secret observability-grafana -o jsonpath='{.data.admin-password}' | base64 -d && echo
kubectl -n observability port-forward svc/observability-grafana 3001:80
```

Then open `http://localhost:3001` and use the `Temir Run Correlation` dashboard.

TraceQL baseline query by run:

```traceql
{ span.temir.run_id = "run_xxx" }
```

## 5) Day-to-day usage (Sentry + Grafana/Tempo)

### A) Start in Sentry (errors and regressions)

1. Open Sentry project and filter:
   - `environment:production`
   - optional `release:<git-sha>`
2. Open an issue or transaction.
3. In event tags, copy correlation keys when present:
   - `run_id`
   - `helper_id`
   - `install_id`

### B) Pivot to Tempo traces in Grafana

1. Open Grafana (`http://localhost:3001` when port-forwarded).
2. Go to **Explore** and select datasource **Tempo**.
3. Query by run id:

```traceql
{ span.temir.run_id = "run_xxx" }
```

4. Query by helper/surface:

```traceql
{ span.temir.helper_id = "helper_abc" && span.temir.surface = "console" }
```

5. Open a trace and inspect:
   - critical path latency
   - failing span name + attributes
   - service boundary (API vs temporal-worker)

### C) Validate runtime config quickly

```bash
kubectl -n temir-production exec deploy/temir-platform-api -- env | egrep 'SENTRY_|OTEL_'
kubectl -n temir-production exec deploy/temir-platform-temporal-worker -- env | egrep 'SENTRY_|OTEL_'
```

### D) Operator rule of thumb

- Use **Sentry** to detect and prioritize issues (error grouping, releases, alerting).
- Use **Tempo/Grafana** to understand execution flow and latency across services.
- Use shared keys (`run_id`, `helper_id`, `install_id`) to jump between both quickly.
