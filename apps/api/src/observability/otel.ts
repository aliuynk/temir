/**
 * OpenTelemetry bootstrap for the API.
 * Uses dynamic imports with non-literal specifiers so the API can run without OTEL deps present.
 */
/* eslint-disable @typescript-eslint/no-explicit-any */

let sdk: any | undefined;

async function load(moduleName: string): Promise<any> {
  // Dynamic import with variable specifier avoids TypeScript module resolution at build time.
  // eslint-disable-next-line @typescript-eslint/ban-ts-comment
  // @ts-ignore
  return import(moduleName);
}

export async function startObservability(): Promise<any | undefined> {
  if (process.env.OTEL_ENABLED !== 'true') return undefined;

  try {
    const [
      api,
      autoInstr,
      metricsExporter,
      traceExporterMod,
      resourcesMod,
      sdkMetricsMod,
      sdkNodeMod,
      semconvMod,
    ] = await Promise.all([
      load(process.env.OTEL_API_MODULE ?? '@opentelemetry/api'),
      load(process.env.OTEL_AUTO_MODULE ?? '@opentelemetry/auto-instrumentations-node'),
      load(process.env.OTEL_METRICS_EXPORTER_MODULE ?? '@opentelemetry/exporter-metrics-otlp-http'),
      load(process.env.OTEL_TRACES_EXPORTER_MODULE ?? '@opentelemetry/exporter-trace-otlp-http'),
      load(process.env.OTEL_RESOURCES_MODULE ?? '@opentelemetry/resources'),
      load(process.env.OTEL_SDK_METRICS_MODULE ?? '@opentelemetry/sdk-metrics'),
      load(process.env.OTEL_SDK_NODE_MODULE ?? '@opentelemetry/sdk-node'),
      load(process.env.OTEL_SEMCONV_MODULE ?? '@opentelemetry/semantic-conventions'),
    ]);

    const { diag, DiagConsoleLogger, DiagLogLevel } = api;
    const { getNodeAutoInstrumentations } = autoInstr;
    const { OTLPMetricExporter } = metricsExporter;
    const { OTLPTraceExporter } = traceExporterMod;
    const { Resource } = resourcesMod;
    const { PeriodicExportingMetricReader } = sdkMetricsMod;
    const { NodeSDK } = sdkNodeMod;
    const { SemanticResourceAttributes } = semconvMod;

    const endpoint = process.env.OTEL_EXPORTER_OTLP_ENDPOINT?.replace(/\/$/, '');
    const traceExporter = endpoint ? new OTLPTraceExporter({ url: `${endpoint}/v1/traces` }) : undefined;
    const metricExporter = endpoint ? new OTLPMetricExporter({ url: `${endpoint}/v1/metrics` }) : undefined;

    const SERVICE_NAME = process.env.OTEL_SERVICE_NAME ?? 'ac-api';
    const SERVICE_NAMESPACE = process.env.OTEL_SERVICE_NAMESPACE ?? 'agent-commons';
    const SERVICE_VERSION = process.env.OTEL_SERVICE_VERSION ?? process.env.npm_package_version;

    const resource = new Resource({
      [SemanticResourceAttributes.SERVICE_NAME]: SERVICE_NAME,
      [SemanticResourceAttributes.SERVICE_NAMESPACE]: SERVICE_NAMESPACE,
      [SemanticResourceAttributes.SERVICE_VERSION]: SERVICE_VERSION,
    });

    const logLevel = (process.env.OTEL_LOG_LEVEL?.toLowerCase() ?? 'warn') as
      | 'debug'
      | 'info'
      | 'warn'
      | 'error'
      | 'none';
    const diagLevelMap: Record<typeof logLevel, number> = {
      debug: DiagLogLevel.DEBUG,
      info: DiagLogLevel.INFO,
      warn: DiagLogLevel.WARN,
      error: DiagLogLevel.ERROR,
      none: DiagLogLevel.NONE,
    };
    diag.setLogger(new DiagConsoleLogger(), diagLevelMap[logLevel]);

    sdk = new NodeSDK({
      resource,
      traceExporter,
      metricReader: metricExporter
        ? new PeriodicExportingMetricReader({
            exporter: metricExporter,
            exportIntervalMillis: 10000,
          })
        : undefined,
      instrumentations: getNodeAutoInstrumentations({
        '@opentelemetry/instrumentation-http': {
          ignoreIncomingRequestHook: (req: any) => req.url?.includes('/health') ?? false,
        },
      }),
    });

    await sdk.start();
    return sdk;
  } catch (err) {
    // eslint-disable-next-line no-console
    console.warn('OTEL disabled: failed to initialize exporters', err);
    return undefined;
  }
}

export async function shutdownObservability(): Promise<void> {
  if (!sdk) return;
  try {
    await sdk.shutdown();
  } catch (err) {
    // eslint-disable-next-line no-console
    console.error('Failed to shutdown OTEL SDK', err);
  }
}
