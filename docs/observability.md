Status: Active
Owner: Platform / SRE

# Observability & Monitoring Standard

This document defines how we instrument, observe, and debug the platform across API, Temporal worker, host agent, proxies, and web surfaces. The goal is **no black boxes**: every run is traceable end-to-end (logs + metrics + traces + receipts), and regressions surface quickly with clear ownership.

## Objectives

- **Correlate everything by `run_id`** (and `install_id`, `helper_id`, `surface`, `host_id`).
- **Detect and triage fast**: actionable alerts on error spikes, latency regression, refund/quarantine triggers.
- **Privacy by design**: structured logs with redaction/scrubbing; receipts are the user-visible audit trail.
- **Portability**: OpenTelemetry for traces/metrics; structured logs (JSON) for any log backend; Sentry is additive, not the only source.

## Core Standards (apply to all services)

- **Correlation fields** on every log line, span, and metric label: `run_id`, `install_id`, `helper_id`, `tenant_id`, `surface`, `source`, `host_id`, `trace_id`.
- **Structured logging** only (JSON). No printf logs.
- **Redaction/scrubbing**: never log inputs/outputs/headers marked sensitive; default-deny body logging.
- **Semantic metrics**: counters/gauges/histograms with stable naming; label cardinality kept low (`helper_id`, `surface`, `host_id`, `source`, `status`).
- **Tracing**: OpenTelemetry everywhere; propagate W3C trace context across HTTP/gRPC and into Temporal activities and host-agent requests.
- **Receipts as user-facing observability**: every run produces a receipt with steps, durations, costs, host info, and `trace_id`.

## Logging

- **API (NestJS / pino)**:
  - Add a request-scoped logger interceptor that injects correlation fields from headers/body (`run_id`, `install_id`, `helper_id`, `surface`, `host_id`, `trace_id`).
  - Log at `info` for lifecycle events, `warn` for user errors, `error` for server faults; include `error_code` for normalized errors.
- **Temporal worker**:
  - Wrap workflow/activities with a logger that copies correlation fields from workflow input; emit start/finish/retry logs per activity.
- **Host agent (Go)**:
  - Use `zap`/`slog` with the same fields; log dispatch start/end, external call result, receipt signing/upload, and validation/refund paths.
- **Proxies (Slack/others)**:
  - Log request verification and forwarders with correlation IDs and rate-limit outcomes.

## Metrics

- **Prometheus/OTEL** as the format. Namespaces: `temir_api_*`, `temir_worker_*`, `temir_host_*`.
- **API/Temporal**:
  - Counters: `temir_api_runs_started_total`, `temir_api_runs_failed_total`, `temir_api_runs_refunded_total`.
  - Histograms: `temir_api_run_latency_ms`, `temir_api_host_dispatch_latency_ms`.
  - Labels: `helper_id`, `surface`, `source`, `host_id`, `status`.
- **Host agent**:
  - Counters: `temir_host_runs_started_total`, `temir_host_runs_failed_total`, `temir_host_receipt_sign_failures_total`.
  - Histograms: `temir_host_integration_latency_ms` (label `source` = `n8n|openai|external_http|huggingface`).
- **Quality/health** (derived dashboards/alerts):
  - Success rate, p95 latency, refund rate per helper/host/surface.
  - Temporal activity retry rate.

## Tracing

- **OpenTelemetry** end-to-end:
  - API: start a span on intake; attach correlation attributes.
  - Temporal: enable OTEL for workflows/activities; propagate context into activity calls. Because Temporal is an async boundary, capture a W3C carrier at workflow start (`RunWorkflowInput.traceContext`) and inject it into outbound calls from worker activities.
  - Host agent: accept/extract W3C trace headers; start spans for external calls and receipt signing.
  - External calls: include `run_id` metadata where possible (e.g., n8n/OpenAI payloads).
- **Receipts**: include the top-level `trace_id` so UI/operators can jump from receipt → trace.
- **Exporter**: OTLP collector (self-hosted or vendor). Keep sampling configurable; default 5–10% in prod until volumes justify tail-based sampling.

## Error & Performance Monitoring (Sentry or equivalent)

- Use Sentry for browser + server (Next.js), API, Temporal worker. Go host agent: optional, can stay on logs/metrics.
- Tag every event/transaction with `run_id`, `helper_id`, `install_id`, `surface`, `host_id`, environment, release.
- Enable PI/secret scrubbing; disable body capture unless explicitly safe.
- Alert on error-rate and Apdex regressions per surface/helper.

## Health & Alerts

- **Golden signals**: traffic, errors, latency, saturation per service.
- **Run health SLOs** (starter):
  - Success rate ≥ 99% per helper/host over 1h.
  - p95 run latency < 5s (Console/Hosted), < 8s (Slack).
  - Refund rate < 1% per helper over 24h.
- **Alert routes**: Ops on-call for platform errors, Partner/Builder success for helper-specific regressions.

## Run Event Model (authoritative)

- Canonical fields: `run_id`, `install_id`, `helper_id`, `helper_version`, `surface`, `source`, `host_id`, `status`, `stage` (`intake|dispatch|host|receipt|ledger|refund`), `error_code`, `error_message`, `duration_ms`, `timestamp`, `trace_id`.
- Persist to `app_control.run_events`; ship to log pipeline; render in UI timelines as-is.

## Implementation Checklist (phase 1)

1. **Correlation plumbing**: standardize header/ctx keys (`x-temir-run-id`, `x-temir-trace-id`, etc.) and apply to API, Temporal, host agent, proxies.
2. **Structured logger setup**: request-scoped logger in API; workflow/activity logger in Temporal; zap/slog in host agent.
3. **OTEL bootstrap**: add OTEL SDK to API + Temporal + host agent; enable OTLP exporter (env-driven).
4. **Metrics base set**: add the counters/histograms above; expose Prometheus endpoints where supported.
5. **Sentry wiring** (optional but recommended): add SDKs with tag enrichment and scrubbing.
6. **UI surfacing**: include `trace_id` in receipts and run detail views; expose run health scores in Console.
7. **Dashboards & alerts**: build initial Grafana/Sentry alert rules for error rate and latency regressions.

### Current state (API)

- **Logging**: `nestjs-pino` is configured with correlation injection (`run_id`, `install_id`, `helper_id`, `surface`, `source`, `host_id`, `tenant_id`, `trace_id`, `request_id`) via `apps/api/src/modules/observability/correlation.ts`. Headers (`x-temir-*`) are preferred; payload fields are fallback.
- **Tracing bootstrap**: OTEL Node SDK is wired in `apps/api/src/observability/otel.ts`, enabled when `OTEL_ENABLED=true`. OTLP trace export is configured from `OTEL_EXPORTER_OTLP_ENDPOINT`; service name/namespace/version via `OTEL_SERVICE_NAME`, `OTEL_SERVICE_NAMESPACE`, `OTEL_SERVICE_VERSION`.
- **Correlation tagging**: API middleware stamps active spans with `temir.*` attributes and sets matching Sentry tags (`run_id`, `install_id`, `helper_id`, `tenant_id`, etc.) for run-level pivoting.
- **Process lifecycle**: OTEL starts before Nest boot and shuts down on SIGINT/SIGTERM.

### Current state (Temporal worker)

- **Logging**: Pino logger with safe defaults and redaction; correlation child logger helper (`withRun`) used in activities to stamp `run_id`, `install_id`, `helper_id`, `surface`, `source`, `tenant_id`.
- **Tracing/Metrics bootstrap**: OTEL Node SDK in `apps/temporal-worker/src/observability/otel.ts`, enabled with `OTEL_ENABLED=true` and OTLP endpoint envs; service name defaults to `temir-temporal-worker`.
- **Metrics export toggle**: worker OTEL metrics export is gated by `OTEL_METRICS_ENABLED=true`. Keep it `false` in the current trace-only production baseline until a metrics pipeline/backend is deployed.
- **Correlation tagging**: activity boundaries apply correlation keys to active OTEL spans and Sentry tags for `run_id`/`helper_id`/`install_id` searchability.
- **Trace propagation**: Workflow start carrier (`RunWorkflowInput.traceContext`) is extracted in activities and injected into outbound HTTP calls (host-agent dispatch, L1 webhooks, L2 Host Controller, internal control-plane calls).
- **Process lifecycle**: Worker starts OTEL before connecting and shuts OTEL down on SIGINT/SIGTERM.

### Config reference (API)

- `OTEL_ENABLED` (bool): enable OTEL SDK. Default: false.
- `OTEL_EXPORTER_OTLP_ENDPOINT`: base OTLP endpoint (e.g., `http://localhost:4318`); traces use `/v1/traces`.
- `OTEL_SERVICE_NAME`: defaults to `temir-api`.
- `OTEL_SERVICE_NAMESPACE`: defaults to `temir`.
- `OTEL_SERVICE_VERSION`: defaults to package version.
- `OTEL_LOG_LEVEL`: `debug|info|warn|error` (SDK diag logs).
- `OTEL_TRACE_HEADER_ALLOWLIST`: comma-separated propagated tracing headers (`traceparent,tracestate,baggage` by default).
- `OTEL_TRACE_HEADER_DENYLIST`: comma-separated blocked headers (defaults include `authorization`, cookies, and API key headers).

## Non-Goals (yet)

- Full tail-based sampling or adaptive throttling. Start with fixed sampling.
- Deep per-node tracing of external workflow graphs (n8n/OpenAI); we rely on their trace IDs plus our own spans.

## Operating Notes

- Treat observability as code: config via env, code-reviewed, and documented.
- No feature merges without logging + metrics + trace hooks aligned to the standards above.
- Redaction is mandatory anywhere inputs/outputs may contain sensitive data; receipts remain the sanitized audit surface.
