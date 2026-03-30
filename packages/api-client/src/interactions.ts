import { customFetch } from './custom-fetch';

export interface ActiveRunInteraction {
  interactionId: string;
  interactionName: string;
  prompt: string | null;
  context?: Record<string, unknown> | null;
  inputsSchema?: unknown;
  dynamicOptions?: Record<string, unknown> | null;
  priority: 'low' | 'normal' | 'high' | 'critical';
  requiresApproval: boolean;
  deadline: string;
  createdAt: string;
}

export interface RunInteractionSummary {
  interactionId: string;
  interactionName: string;
  status: 'pending' | 'responded' | 'timed_out' | 'skipped';
  prompt: string | null;
  priority: 'low' | 'normal' | 'high' | 'critical';
  requiresApproval: boolean;
  responseAction?: 'respond' | 'skip' | 'abort' | null;
  responderType?: 'human' | 'agent' | null;
  deadline: string;
  createdAt: string;
  respondedAt: string | null;
}

export interface PendingInteractionSummary {
  interactionId: string;
  runId: string;
  interactionName: string;
  prompt: string | null;
  priority: 'low' | 'normal' | 'high' | 'critical';
  requiresApproval: boolean;
  deadline: string;
  createdAt: string;
}

export interface RespondToInteractionRequest {
  action: 'respond' | 'skip' | 'abort';
  data?: Record<string, unknown>;
  message?: string;
}

export type GetActiveInteractionResponse = {
  data: ActiveRunInteraction | null;
  status: 200;
  headers: Headers;
};

export type ListRunInteractionsResponse = {
  data: {
    interactions: RunInteractionSummary[];
  };
  status: 200;
  headers: Headers;
};

export type ListPendingInteractionsResponse = {
  data: {
    interactions: PendingInteractionSummary[];
  };
  status: 200;
  headers: Headers;
};

export type RespondToInteractionResponse = {
  data: {
    interactionId: string;
    status: string;
    action?: 'respond' | 'skip' | 'abort' | null;
    respondedAt?: string | null;
  };
  status: 200;
  headers: Headers;
};

export const getActiveInteractionUrl = (runId: string, tenantId: string) =>
  `/v1/runs/${encodeURIComponent(runId)}/interaction?tenantId=${encodeURIComponent(tenantId)}`;

export const listRunInteractionsUrl = (runId: string, tenantId: string) =>
  `/v1/runs/${encodeURIComponent(runId)}/interactions?tenantId=${encodeURIComponent(tenantId)}`;

export const listPendingInteractionsUrl = (tenantId: string, limit?: number) => {
  const params = new URLSearchParams({ tenantId });
  if (limit !== undefined) {
    params.set('limit', String(limit));
  }

  return `/v1/interactions?${params.toString()}`;
};

export const respondToInteractionUrl = (
  runId: string,
  interactionId: string,
  tenantId: string,
) =>
  `/v1/runs/${encodeURIComponent(runId)}/interactions/${encodeURIComponent(interactionId)}?tenantId=${encodeURIComponent(tenantId)}`;

export const getActiveInteraction = async (
  runId: string,
  tenantId: string,
  options?: RequestInit,
): Promise<GetActiveInteractionResponse> =>
  customFetch<GetActiveInteractionResponse>(getActiveInteractionUrl(runId, tenantId), {
    ...options,
    method: 'GET',
  });

export const listRunInteractions = async (
  runId: string,
  tenantId: string,
  options?: RequestInit,
): Promise<ListRunInteractionsResponse> =>
  customFetch<ListRunInteractionsResponse>(listRunInteractionsUrl(runId, tenantId), {
    ...options,
    method: 'GET',
  });

export const listPendingInteractions = async (
  tenantId: string,
  limit?: number,
  options?: RequestInit,
): Promise<ListPendingInteractionsResponse> =>
  customFetch<ListPendingInteractionsResponse>(listPendingInteractionsUrl(tenantId, limit), {
    ...options,
    method: 'GET',
  });

export const respondToInteraction = async (
  runId: string,
  interactionId: string,
  tenantId: string,
  body: RespondToInteractionRequest,
  options?: RequestInit,
): Promise<RespondToInteractionResponse> =>
  customFetch<RespondToInteractionResponse>(respondToInteractionUrl(runId, interactionId, tenantId), {
    ...options,
    method: 'POST',
    body: JSON.stringify(body),
  });
