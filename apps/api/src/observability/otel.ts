/**
 * OpenTelemetry Instrumentation for Temir API
 *
 * This module initializes OpenTelemetry SDK with:
 * - Automatic HTTP instrumentation
 * - Automatic NestJS instrumentation
 * - Automatic Postgres instrumentation
 * - Custom spans for run lifecycle
 *
 * IMPORTANT: This file must be imported BEFORE any other imports in main.ts
 *
 * Configuration:
 *   OTEL_ENABLED=true                    - Enable/disable telemetry
 *   OTEL_SERVICE_NAME=temir-api             - Service name for traces
 *   OTEL_EXPORTER_OTLP_ENDPOINT          - OTLP collector endpoint
 *   OTEL_EXPORTER_OTLP_PROTOCOL          - Protocol (http/json or grpc)
 *   OTEL_LOG_LEVEL=info                  - SDK log level
 */

import {
  diag,
  DiagConsoleLogger,
  DiagLogLevel,
  trace,
  context,
  propagation,
} from '@opentelemetry/api';
import { getNodeAutoInstrumentations } from '@opentelemetry/auto-instrumentations-node';
import { OTLPTraceExporter } from '@opentelemetry/exporter-trace-otlp-http';
import { NodeSDK } from '@opentelemetry/sdk-node';
import {
  BatchSpanProcessor,
  SimpleSpanProcessor,
  ConsoleSpanExporter,
} from '@opentelemetry/sdk-trace-node';

// Set diagnostic logger based on env
const logLevel = process.env.OTEL_LOG_LEVEL === 'debug' ? DiagLogLevel.DEBUG : DiagLogLevel.INFO;
diag.setLogger(new DiagConsoleLogger(), logLevel);

// Service identification
const serviceName = process.env.OTEL_SERVICE_NAME || 'temir-api';
const serviceVersion = process.env.npm_package_version || '0.1.0';
const environment = process.env.NODE_ENV || 'development';

// Check if telemetry is enabled
const isEnabled = process.env.OTEL_ENABLED === 'true';

const DEFAULT_TRACE_HEADER_ALLOWLIST = ['traceparent', 'tracestate', 'baggage'];
const DEFAULT_TRACE_HEADER_DENYLIST = [
  'authorization',
  'proxy-authorization',
  'cookie',
  'set-cookie',
  'x-api-key',
];

const traceHeaderAllowlist = parseHeaderList(
  process.env.OTEL_TRACE_HEADER_ALLOWLIST,
  DEFAULT_TRACE_HEADER_ALLOWLIST,
);
const traceHeaderDenylist = parseHeaderList(
  process.env.OTEL_TRACE_HEADER_DENYLIST,
  DEFAULT_TRACE_HEADER_DENYLIST,
);

let sdk: InstanceType<typeof NodeSDK> | null = null;

/**
 * Initialize OpenTelemetry SDK.
 *
 * Call this at the very beginning of main.ts, before any imports.
 * Returns the SDK instance for graceful shutdown.
 */
export async function startObservability(): Promise<InstanceType<typeof NodeSDK> | null> {
  if (!isEnabled) {
    console.log('[OpenTelemetry] Disabled (OTEL_ENABLED != true)');
    return null;
  }

  const endpoint = process.env.OTEL_EXPORTER_OTLP_ENDPOINT || 'http://localhost:4318';

  console.log(`[OpenTelemetry] Initializing with service=${serviceName}, endpoint=${endpoint}`);

  // Create trace exporter
  const traceExporter = new OTLPTraceExporter({
    url: `${endpoint}/v1/traces`,
  });

  // Use batch processor in production, simple in development
  const spanProcessor =
    environment === 'production'
      ? new BatchSpanProcessor(traceExporter, {
          maxQueueSize: 2048,
          maxExportBatchSize: 512,
          scheduledDelayMillis: 5000,
        })
      : new SimpleSpanProcessor(traceExporter);

  // Also log to console in development
  const consoleProcessor =
    environment === 'development' ? new SimpleSpanProcessor(new ConsoleSpanExporter()) : undefined;

  // Note: Resource is auto-detected via OTEL_SERVICE_NAME, OTEL_SERVICE_VERSION env vars
  // or via the serviceName option. This avoids version conflicts between packages.
  // Set OTEL_SERVICE_VERSION env var for version tracking.
  sdk = new NodeSDK({
    serviceName,
    spanProcessors: consoleProcessor ? [spanProcessor, consoleProcessor] : [spanProcessor],
    instrumentations: [
      getNodeAutoInstrumentations({
        // Customize instrumentations
        '@opentelemetry/instrumentation-http': {
          ignoreIncomingRequestHook: (req: { url?: string }) => {
            // Ignore health check and metrics endpoints
            const url = req.url ?? '';
            return url === '/health' || url === '/metrics';
          },
        },
        '@opentelemetry/instrumentation-fs': {
          enabled: false, // Too noisy
        },
        '@opentelemetry/instrumentation-dns': {
          enabled: false, // Too noisy
        },
        // Disable OpenAI instrumentation to avoid type errors
        // when openai package is not installed
        '@opentelemetry/instrumentation-openai': {
          enabled: false,
        },
      }),
    ],
  });

  await sdk.start();

  console.log('[OpenTelemetry] SDK started');

  return sdk;
}

// Alias for backward compatibility
export const initOtel = startObservability;

/**
 * Shutdown OpenTelemetry SDK.
 * Call this during graceful shutdown.
 */
export async function shutdownObservability(): Promise<void> {
  if (sdk) {
    await sdk.shutdown();
    sdk = null;
    console.log('[OpenTelemetry] SDK shut down');
  }
}

// Alias for backward compatibility
export const shutdownOtel = shutdownObservability;

/**
 * Get the active tracer for custom spans.
 */
export function getTracer(name: string = 'temir-api') {
  return trace.getTracer(name, serviceVersion);
}

/**
 * Custom span attributes for Temir.
 */
export const TEMIR_ATTRIBUTES = {
  RUN_ID: 'temir.run_id',
  TENANT_ID: 'temir.tenant_id',
  HELPER_ID: 'temir.helper_id',
  INSTALL_ID: 'temir.install_id',
  SURFACE: 'temir.surface',
  HOST_ID: 'temir.host_id',
  PRICE_MINOR: 'temir.price_minor',
  CURRENCY: 'temir.currency',
} as const;

/**
 * Add Temir context to the current span.
 */
export function setRunContext(attrs: {
  runId?: string;
  tenantId?: string;
  helperId?: string;
  installId?: string;
  surface?: string;
  hostId?: string;
  priceMinor?: number;
  currency?: string;
}): void {
  const span = trace.getActiveSpan();
  if (!span) return;

  if (attrs.runId) span.setAttribute(TEMIR_ATTRIBUTES.RUN_ID, attrs.runId);
  if (attrs.tenantId) span.setAttribute(TEMIR_ATTRIBUTES.TENANT_ID, attrs.tenantId);
  if (attrs.helperId) span.setAttribute(TEMIR_ATTRIBUTES.HELPER_ID, attrs.helperId);
  if (attrs.installId) span.setAttribute(TEMIR_ATTRIBUTES.INSTALL_ID, attrs.installId);
  if (attrs.surface) span.setAttribute(TEMIR_ATTRIBUTES.SURFACE, attrs.surface);
  if (attrs.hostId) span.setAttribute(TEMIR_ATTRIBUTES.HOST_ID, attrs.hostId);
  if (attrs.priceMinor !== undefined)
    span.setAttribute(TEMIR_ATTRIBUTES.PRICE_MINOR, attrs.priceMinor);
  if (attrs.currency) span.setAttribute(TEMIR_ATTRIBUTES.CURRENCY, attrs.currency);
}

/**
 * Inject trace context into outbound headers.
 * Use this when calling external services (host agent, proxies).
 */
export function injectTraceContext(headers: Record<string, string>): Record<string, string> {
  const carrier: Record<string, string> = {};
  propagation.inject(context.active(), carrier);

  for (const [key, value] of Object.entries(carrier)) {
    const normalizedKey = key.toLowerCase();
    if (!shouldPropagateTraceHeader(normalizedKey)) {
      continue;
    }
    headers[normalizedKey] = value;
  }

  return headers;
}

/**
 * Extract trace context from incoming headers.
 * Use this to continue traces from upstream services.
 */
export function extractTraceContext(headers: Record<string, string | string[] | undefined>): void {
  // Convert headers to format expected by propagation.extract
  const normalizedHeaders: Record<string, string> = {};
  for (const [key, value] of Object.entries(headers)) {
    const normalizedKey = key.toLowerCase();
    if (!shouldPropagateTraceHeader(normalizedKey)) {
      continue;
    }

    if (typeof value === 'string') {
      normalizedHeaders[normalizedKey] = value;
    } else if (Array.isArray(value) && value.length > 0 && value[0] !== undefined) {
      normalizedHeaders[normalizedKey] = value[0];
    }
  }

  propagation.extract(context.active(), normalizedHeaders);
}

function parseHeaderList(raw: string | undefined, defaults: readonly string[]): Set<string> {
  if (!raw || raw.trim().length === 0) {
    return new Set(defaults);
  }

  const values = raw
    .split(',')
    .map((item) => item.trim().toLowerCase())
    .filter((item) => item.length > 0);

  if (values.length === 0) {
    return new Set(defaults);
  }

  return new Set(values);
}

function shouldPropagateTraceHeader(headerName: string): boolean {
  if (traceHeaderDenylist.has(headerName)) {
    return false;
  }

  return traceHeaderAllowlist.has(headerName);
}

/**
 * Create a custom span for a specific operation.
 *
 * Usage:
 *   const result = await withSpan('ledger.recordPosting', async (span) => {
 *     span.setAttribute('entries_count', entries.length);
 *     return await ledgerService.recordPosting(entries);
 *   });
 */
export async function withSpan<T>(
  name: string,
  fn: (span: ReturnType<ReturnType<typeof getTracer>['startSpan']>) => Promise<T>,
): Promise<T> {
  const tracer = getTracer();
  const span = tracer.startSpan(name);

  try {
    const result = await fn(span);
    span.setStatus({ code: 1 }); // OK
    return result;
  } catch (error) {
    span.setStatus({
      code: 2, // ERROR
      message: error instanceof Error ? error.message : 'Unknown error',
    });
    span.recordException(error as Error);
    throw error;
  } finally {
    span.end();
  }
}
