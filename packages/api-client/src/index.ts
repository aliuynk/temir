export { customFetch } from './custom-fetch';
export * from './generated/api';
export * from './generated/model';

// Tenant API
export * from './tenant';

// Runs API
export * from './runs';

// Receipts API
export * from './receipts';

// Billing API
export * from './billing';

// Credits API
export * from './credits';

// Builder API
export * from './builder';

// Backward compatibility aliases
import type { RunRequest, RunRequestSource, RunResponse } from './generated/model';

export type CreateRunPayload = RunRequest;
export type CreateRunResponse = RunResponse;
export type GetRunResponse = RunResponse;
export type RunSourceDto = RunRequestSource;

// Re-export specific types if they were manually defined and are still needed by consumers
// but ideally consumers should migrate to the generated types.
// For now, we assume the generated types cover the needs.
