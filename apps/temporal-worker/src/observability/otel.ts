import type { NodeSDK } from '@opentelemetry/sdk-node';

async function load(moduleName: string): Promise<any> {
  // Dynamic import with variable specifier to avoid hard dependency when OTEL packages are absent.
  return import(moduleName);
}

let sdk: NodeSDK | undefined;

export async function startObservability(): Promise<NodeSDK | undefined> {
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

    const OTEL_ENDPOINT = process.env.OTEL_EXPORTER_OTLP_ENDPOINT;
    const SERVICE_NAME = process.env.OTEL_SERVICE_NAME ?? 'temir-temporal-worker';
    const SERVICE_NAMESPACE = process.env.OTEL_SERVICE_NAMESPACE ?? 'temir';
    const SERVICE_VERSION =
      process.env.OTEL_SERVICE_VERSION ?? process.env.npm_package_version ?? '0.0.0';
    const metricsEnabled = process.env.OTEL_METRICS_ENABLED === 'true';
    if (!metricsEnabled && !process.env.OTEL_METRICS_EXPORTER) {
      // NodeSDK can auto-configure an OTLP metrics exporter from defaults. Force metrics off for
      // the trace-only baseline unless metrics are explicitly enabled.
      process.env.OTEL_METRICS_EXPORTER = 'none';
    }
    if (!process.env.OTEL_LOGS_EXPORTER) {
      // The baseline stack is trace-only. Prevent NodeSDK OTLP logs auto-export unless explicitly
      // configured when a logs pipeline is provisioned.
      process.env.OTEL_LOGS_EXPORTER = 'none';
    }

    const sanitizedEndpoint = OTEL_ENDPOINT?.replace(/\/$/, '');
    const traceExporter = sanitizedEndpoint
      ? new OTLPTraceExporter({ url: `${sanitizedEndpoint}/v1/traces` })
      : undefined;
    const metricExporter =
      sanitizedEndpoint && metricsEnabled
        ? new OTLPMetricExporter({ url: `${sanitizedEndpoint}/v1/metrics` })
        : undefined;

    const resource = new Resource({
      [SemanticResourceAttributes.SERVICE_NAME]: SERVICE_NAME,
      [SemanticResourceAttributes.SERVICE_NAMESPACE]: SERVICE_NAMESPACE,
      [SemanticResourceAttributes.SERVICE_VERSION]: SERVICE_VERSION,
    });

    type LogLevel = 'debug' | 'info' | 'warn' | 'error' | 'none';
    const logLevel = (process.env.OTEL_LOG_LEVEL?.toLowerCase() ?? 'warn') as LogLevel;
    const diagLevelMap: Record<LogLevel, number> = {
      debug: DiagLogLevel.DEBUG,
      info: DiagLogLevel.INFO,
      warn: DiagLogLevel.WARN,
      error: DiagLogLevel.ERROR,
      none: DiagLogLevel.NONE,
    };
    diag.setLogger(new DiagConsoleLogger(), diagLevelMap[logLevel]);

    const instance = new NodeSDK({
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
          ignoreIncomingRequestHook: () => true,
        },
      }),
    });

    await instance.start();
    sdk = instance;
    return instance;
  } catch (err) {
    console.warn('OTEL disabled: failed to initialize exporters', err);
    return undefined;
  }
}

export async function shutdownObservability(): Promise<void> {
  const currentSdk = sdk;
  if (!currentSdk) return;
  await currentSdk.shutdown().catch((err: unknown) => {
    console.error('Failed to shutdown OTEL SDK', err);
  });
}
