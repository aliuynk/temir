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
