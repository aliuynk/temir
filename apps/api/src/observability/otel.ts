import { diag, DiagConsoleLogger, DiagLogLevel } from '@opentelemetry/api';
import { getNodeAutoInstrumentations } from '@opentelemetry/auto-instrumentations-node';
import { OTLPMetricExporter } from '@opentelemetry/exporter-metrics-otlp-http';
import { OTLPTraceExporter } from '@opentelemetry/exporter-trace-otlp-http';
import { Resource } from '@opentelemetry/resources';
import { NodeSDK } from '@opentelemetry/sdk-node';
import { PeriodicExportingMetricReader } from '@opentelemetry/sdk-metrics';
import { SemanticResourceAttributes } from '@opentelemetry/semantic-conventions';

const OTEL_ENABLED = process.env.OTEL_ENABLED === 'true';
const OTEL_ENDPOINT = process.env.OTEL_EXPORTER_OTLP_ENDPOINT;
const SERVICE_NAME = process.env.OTEL_SERVICE_NAME ?? 'ac-api';
const SERVICE_NAMESPACE = process.env.OTEL_SERVICE_NAMESPACE ?? 'agent-commons';
const SERVICE_VERSION = process.env.OTEL_SERVICE_VERSION ?? process.env.npm_package_version;

// Use console diag for visibility during bring-up; can be muted via OTEL_LOG_LEVEL=none
const logLevel = (process.env.OTEL_LOG_LEVEL?.toLowerCase() ?? 'warn') as
  | 'debug'
  | 'info'
  | 'warn'
  | 'error'
  | 'none';

const diagLevelMap: Record<typeof logLevel, DiagLogLevel> = {
  debug: DiagLogLevel.DEBUG,
  info: DiagLogLevel.INFO,
  warn: DiagLogLevel.WARN,
  error: DiagLogLevel.ERROR,
  none: DiagLogLevel.NONE,
};

diag.setLogger(new DiagConsoleLogger(), diagLevelMap[logLevel]);

let sdk: NodeSDK | undefined;

export async function startObservability(): Promise<NodeSDK | undefined> {
  if (!OTEL_ENABLED) {
    return undefined;
  }

  const traceExporter = OTEL_ENDPOINT
    ? new OTLPTraceExporter({ url: `${OTEL_ENDPOINT.replace(/\/$/, '')}/v1/traces` })
    : undefined;

  const metricExporter = OTEL_ENDPOINT
    ? new OTLPMetricExporter({ url: `${OTEL_ENDPOINT.replace(/\/$/, '')}/v1/metrics` })
    : undefined;

  const resource = new Resource({
    [SemanticResourceAttributes.SERVICE_NAME]: SERVICE_NAME,
    [SemanticResourceAttributes.SERVICE_NAMESPACE]: SERVICE_NAMESPACE,
    [SemanticResourceAttributes.SERVICE_VERSION]: SERVICE_VERSION,
  });

  sdk = new NodeSDK({
    resource,
    traceExporter,
    metricReader: metricExporter
      ? new PeriodicExportingMetricReader({ exporter: metricExporter, exportIntervalMillis: 10000 })
      : undefined,
    instrumentations: getNodeAutoInstrumentations({
      '@opentelemetry/instrumentation-http': {
        ignoreIncomingRequestHook: (req) => req.url?.includes('/health') ?? false,
      },
    }),
  });

  await sdk.start();
  return sdk;
}

export async function shutdownObservability(): Promise<void> {
  if (!sdk) return;
  await sdk.shutdown().catch((err) => {
    // eslint-disable-next-line no-console
    console.error('Failed to shutdown OTEL SDK', err);
  });
}
