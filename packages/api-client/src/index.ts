export { customFetch } from './custom-fetch';
export * from './generated/api';
export { postV1PaymentsCheckout } from './generated/api';
export * from './generated/model';
export * from './utils';

// Builder API
export * from './builder';

// Slack API
export * from './slack';

// Hosting Credits API
export * from './hosting';

// Exports are now handled via generated/api and generated/model

// Backward compatibility aliases
import type { RunRequest, RunRequestSource, RunResponse } from './generated/model';

export type CreateRunPayload = RunRequest;
export type CreateRunResponse = RunResponse;
export type GetRunResponse = RunResponse;
export type RunSourceDto = RunRequestSource;

// Re-export specific types if they were manually defined and are still needed by consumers
// but ideally consumers should migrate to the generated types.
// For now, we assume the generated types cover the needs.
