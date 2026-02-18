import { trace } from '@opentelemetry/api';
import * as Sentry from '@sentry/node';

type RunCorrelationInput = {
  runId?: string;
  installId?: string;
  helperId?: string;
  helperVersion?: string;
  surface?: string;
  source?: string;
  tenantId?: string;
  hostId?: string;
};

/**
 * Apply run correlation keys to the active OTEL span and Sentry scope.
 * Call this at activity boundaries to keep traces/errors searchable by run metadata.
 */
export function bindRunCorrelation(input: RunCorrelationInput): void {
  const span = trace.getActiveSpan();
  if (span) {
    if (input.runId) span.setAttribute('temir.run_id', input.runId);
    if (input.installId) span.setAttribute('temir.install_id', input.installId);
    if (input.helperId) span.setAttribute('temir.helper_id', input.helperId);
    if (input.helperVersion) span.setAttribute('temir.helper_version', input.helperVersion);
    if (input.surface) span.setAttribute('temir.surface', input.surface);
    if (input.source) span.setAttribute('temir.source', input.source);
    if (input.tenantId) span.setAttribute('temir.tenant_id', input.tenantId);
    if (input.hostId) span.setAttribute('temir.host_id', input.hostId);
  }

  const sentryTags: Record<string, string> = {};
  if (input.runId) sentryTags.run_id = input.runId;
  if (input.installId) sentryTags.install_id = input.installId;
  if (input.helperId) sentryTags.helper_id = input.helperId;
  if (input.helperVersion) sentryTags.helper_version = input.helperVersion;
  if (input.surface) sentryTags.surface = input.surface;
  if (input.source) sentryTags.source = input.source;
  if (input.tenantId) sentryTags.tenant_id = input.tenantId;
  if (input.hostId) sentryTags.host_id = input.hostId;
  if (Object.keys(sentryTags).length > 0) {
    Sentry.setTags(sentryTags);
  }
}
