import { randomUUID } from 'crypto';
import type { IncomingMessage, ServerResponse } from 'http';

type CorrelationFields = {
  run_id?: string;
  install_id?: string;
  helper_id?: string;
  helper_version?: string;
  surface?: string;
  source?: string;
  host_id?: string;
  tenant_id?: string;
  trace_id?: string;
  request_id?: string;
};

const HEADER_MAP: Record<keyof Omit<CorrelationFields, 'request_id'>, string> = {
  run_id: 'x-temir-run-id',
  install_id: 'x-temir-install-id',
  helper_id: 'x-temir-helper-id',
  helper_version: 'x-temir-helper-version',
  surface: 'x-temir-surface',
  source: 'x-temir-source',
  host_id: 'x-temir-host-id',
  tenant_id: 'x-temir-tenant-id',
  trace_id: 'x-temir-trace-id',
};

type PinoReq = IncomingMessage & { body?: Record<string, unknown>; id?: string | number };

/**
 * Ensure every request has a durable ID for cross-service correlation.
 */
export function genRequestId(req: PinoReq): string {
  const headerId = req.headers['x-request-id'];
  if (typeof headerId === 'string' && headerId.trim().length > 0) return headerId;
  if (Array.isArray(headerId) && headerId[0]) return headerId[0];
  if (req.id) return String(req.id);
  return randomUUID();
}

/**
 * Attach correlation fields to pino http logs so every log line carries the same keys.
 * Also reused by downstream services (Temporal, host-agent) for consistent shapes.
 */
export function correlationProps(req: PinoReq, _res?: ServerResponse): CorrelationFields {
  const props: CorrelationFields = {
    request_id: coerceHeader(req, 'x-request-id') ?? (req.id ? String(req.id) : undefined),
  };

  (Object.keys(HEADER_MAP) as Array<keyof typeof HEADER_MAP>).forEach((field) => {
    const value = coerceHeader(req, HEADER_MAP[field]);
    if (value) props[field] = value;
  });

  // Fallback to request body for run metadata (when headers are missing)
  const body = (req as unknown as { body?: Record<string, unknown> }).body;
  if (body && typeof body === 'object') {
    props.run_id ??= stringProp(body, 'runId');
    props.install_id ??= stringProp(body, 'installId');
    props.helper_id ??= stringProp(body, 'helperId');
    props.helper_version ??= stringProp(body, 'helperVersion');
    props.surface ??= stringProp(body, 'surface');
    props.source ??= stringProp(body, 'source');
  }

  return props;
}

function coerceHeader(req: IncomingMessage, header: string): string | undefined {
  const value = req.headers[header];
  if (!value) return undefined;
  if (Array.isArray(value)) return value.find(Boolean);
  if (typeof value === 'string') return value;
  return undefined;
}

function stringProp(body: Record<string, unknown>, key: string): string | undefined {
  const value = body[key];
  return typeof value === 'string' ? value : undefined;
}
