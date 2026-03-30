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

// Catalog discovery API
export * from './agents';
export * from './catalog';
export * from './interactions';

// Exports are now handled via generated/api and generated/model

// Backward compatibility aliases
import type {
  CreateRunRequest,
  CreateRunRequestSource,
  GetRunResponse,
  RunResponse,
} from './generated/model';

export type CreateRunPayload = CreateRunRequest;
export type CreateRunResponse = RunResponse;
export type RunSourceDto = CreateRunRequestSource;

// Historically this repo treated `getRun` as returning a flat `RunResponse`.
// The actual API returns `{ run, receipt, events }`. Keep the name but point to the real shape.
export type GetRunResponseDto = GetRunResponse;

// Re-export specific types if they were manually defined and are still needed by consumers
// but ideally consumers should migrate to the generated types.
// For now, we assume the generated types cover the needs.
