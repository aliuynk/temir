import { context, propagation, ROOT_CONTEXT } from '@opentelemetry/api';

const TRACE_HEADER_KEYS = new Set(['traceparent', 'tracestate', 'baggage']);

export type TraceContextCarrier = Record<string, string>;

function normalizeTraceContextCarrier(
  carrier: TraceContextCarrier | undefined,
): TraceContextCarrier | undefined {
  if (!carrier) return undefined;

  const normalized: TraceContextCarrier = {};
  for (const [key, value] of Object.entries(carrier)) {
    const lowerKey = key.toLowerCase();
    if (!TRACE_HEADER_KEYS.has(lowerKey)) continue;
    if (typeof value !== 'string' || value.length === 0) continue;
    normalized[lowerKey] = value;
  }

  return Object.keys(normalized).length > 0 ? normalized : undefined;
}

export async function withTraceContext<T>(
  carrier: TraceContextCarrier | undefined,
  fn: () => Promise<T>,
): Promise<T> {
  const normalized = normalizeTraceContextCarrier(carrier);
  if (!normalized) return await fn();

  const extracted = propagation.extract(ROOT_CONTEXT, normalized);
  return await context.with(extracted, fn);
}

export function injectActiveTraceContext(headers: Record<string, string>): void {
  propagation.inject(context.active(), headers);
}
