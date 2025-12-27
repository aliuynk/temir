import {
  RunRequestSource,
  createRun as createRunApi,
  getRun as getRunApi,
  getRunReceipt as getRunReceiptApi,
  type CreateRunRequest,
  type RunResponse,
  type ReceiptSummary,
  type RunEvent,
  type GetRunResponse as GetRunResponseModel,
  type GetRunParams,
  type GetRunReceiptParams,
} from '@temir/api-client';

// Re-export enums / types that callers expect
export { RunRequestSource };
export type CreateRunPayload = CreateRunRequest;
export type CreateRunResponse = RunResponse;
export type GetRunResponse = GetRunResponseModel;
export type RunSourceDto = RunRequestSource;
export type { ReceiptSummary, RunEvent };

/**
 * Thin wrapper over the generated createRun to keep the existing
 * `(payload, options?)` signature used by the run engine.
 */
export function createRun(payload: CreateRunRequest, options?: RequestInit) {
  return createRunApi(payload, options);
}

/**
 * Compatibility wrapper for getRun used by the run engine.
 *
 * Historically we passed `getRun(runIdWithQuery, options)` where
 * `runIdWithQuery` could include `?tenantId=...`. The generated
 * client expects `getRun(id, { tenantId }, options)`. This adapter
 * parses the tenantId out of the query string so existing callers
 * do not need to change.
 */
export function getRun(runIdWithQuery: string, options?: RequestInit) {
  // Use a dummy base URL so we can safely parse the query string
  const url = new URL(runIdWithQuery, 'http://localhost');
  const runId = url.pathname.replace(/^\//, '');
  const tenantIdFromQuery = url.searchParams.get('tenantId');

  if (!tenantIdFromQuery) {
    throw new Error('tenantId is required when fetching a run');
  }

  const tenantId: string = tenantIdFromQuery;
  const params: GetRunParams = { tenantId };
  return getRunApi(runId, params, options);
}

export function getRunReceipt(runIdWithQuery: string, options?: RequestInit) {
  const url = new URL(runIdWithQuery, 'http://localhost');
  const runId = url.pathname.replace(/^\//, '');
  const tenantIdFromQuery = url.searchParams.get('tenantId');

  if (!tenantIdFromQuery) {
    throw new Error('tenantId is required when fetching a run receipt');
  }

  const params: GetRunReceiptParams = { tenantId: tenantIdFromQuery };
  return getRunReceiptApi(runId, params, options);
}
