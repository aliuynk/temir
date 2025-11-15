import type {
  RunWorkflowDispatchResult,
  RunWorkflowError,
  RunWorkflowInput,
} from '@ac/temporal-contracts';

import { runWorkflowDispatchResultSchema } from '@ac/temporal-contracts';

const API_BASE_URL = process.env.RUNS_API_BASE_URL ?? 'http://localhost:4000';
const INTERNAL_TOKEN = process.env.INTERNAL_API_TOKEN ?? 'dev-internal-token';
const USING_DEFAULT_INTERNAL_TOKEN = !process.env.INTERNAL_API_TOKEN;
const HOST_AGENT_URL = process.env.HOST_AGENT_URL ?? 'http://localhost:4200';
const HOST_AGENT_TIMEOUT_MS = Number(process.env.HOST_AGENT_TIMEOUT_MS ?? '45000');

if (USING_DEFAULT_INTERNAL_TOKEN) {
  // eslint-disable-next-line no-console
  console.warn(
    'INTERNAL_API_TOKEN not provided; using default dev-internal-token. Override in production.',
  );
}

async function postTransition(
  runId: string,
  payload: {
    status: string;
    error?: RunWorkflowError | null;
    outputs?: Record<string, unknown>;
    receiptId?: string | null;
    hostId?: string | null;
  },
): Promise<void> {
  if (!INTERNAL_TOKEN) {
    throw new Error('INTERNAL_API_TOKEN must be configured for run status transitions');
  }

  const response = await fetch(`${API_BASE_URL}/internal/runs/${runId}/transition`, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      'x-ac-internal-token': INTERNAL_TOKEN,
    },
    body: JSON.stringify(payload),
  });

  if (!response.ok) {
    const text = await response.text();
    throw new Error(`Failed to transition run ${runId} (status=${response.status}): ${text}`);
  }
}

export async function markRunAsRunning(input: RunWorkflowInput): Promise<void> {
  await postTransition(input.runId, { status: 'running' });
}

export interface FinalizeRunArgs {
  runId: string;
  status: 'succeeded' | 'failed' | 'cancelled' | 'refunded';
  error?: RunWorkflowError | null;
  outputs?: Record<string, unknown>;
  receiptId?: string | null;
  hostId?: string | null;
}

export async function finalizeRun(args: FinalizeRunArgs): Promise<void> {
  await postTransition(args.runId, {
    status: args.status,
    error: args.error ?? null,
    outputs: args.outputs,
    receiptId: args.receiptId,
    hostId: args.hostId,
  });
}

interface HostDispatchResponse {
  status: 'ok' | 'error';
  outputs?: Record<string, unknown>;
  receiptId?: string | null;
  receiptUrl?: string | null;
  hostId?: string | null;
  error?: RunWorkflowError;
}

function toDispatchResult(
  runId: string,
  response: HostDispatchResponse,
): RunWorkflowDispatchResult {
  if (response.status === 'ok') {
    return runWorkflowDispatchResultSchema.parse({
      status: 'succeeded',
      outputs: response.outputs ?? {},
      receiptId: response.receiptId ?? undefined,
      receiptUrl: response.receiptUrl ?? undefined,
      hostId: response.hostId ?? undefined,
    });
  }

  if (!response.error) {
    return {
      status: 'failed',
      error: {
        reason: 'host_error',
        message: `Host agent returned error without detail for run ${runId}`,
      },
    };
  }

  return {
    status: 'failed',
    error: response.error,
  };
}

function buildDispatchError(
  reason: string,
  message: string,
  details?: Record<string, unknown>,
): RunWorkflowDispatchResult {
  return {
    status: 'failed',
    error: {
      reason,
      message,
      details,
      retryable: reason === 'host_unreachable' || reason === 'host_timeout',
    },
  };
}

export async function dispatchRun(input: RunWorkflowInput): Promise<RunWorkflowDispatchResult> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), HOST_AGENT_TIMEOUT_MS);
  const url = `${HOST_AGENT_URL.replace(/\/$/, '')}/runs`;

  try {
    const response = await fetch(url, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        'x-ac-run-id': input.runId,
        'x-ac-install-id': input.installId,
        'x-ac-helper-id': input.helperId,
        'x-ac-run-token': input.runToken,
      },
      body: JSON.stringify({
        runId: input.runId,
        installId: input.installId,
        helperId: input.helperId,
        helperVersion: input.helperVersion,
        tenantId: input.tenantId,
        surface: input.surface,
        priceMinor: input.priceMinor,
        currency: input.currency,
        source: input.source,
        inputs: input.inputs,
        metadata: input.metadata ?? {},
        runToken: input.runToken,
      }),
      signal: controller.signal,
    });

    const rawBody = await response.text();

    if (!response.ok) {
      return buildDispatchError('host_error', `Host agent responded with ${response.status}`, {
        responseBody: rawBody,
      });
    }

    let json: HostDispatchResponse;
    try {
      json = rawBody ? (JSON.parse(rawBody) as HostDispatchResponse) : { status: 'ok' };
    } catch (parseError) {
      return buildDispatchError('host_error', 'Host agent returned invalid JSON', {
        responseBody: rawBody,
        parseMessage: (parseError as Error).message,
      });
    }

    return toDispatchResult(input.runId, json);
  } catch (error) {
    if ((error as Error).name === 'AbortError') {
      return buildDispatchError('host_timeout', 'Host agent request timed out');
    }

    return buildDispatchError('host_unreachable', 'Failed to reach host agent', {
      message: (error as Error).message,
    });
  } finally {
    clearTimeout(timeout);
  }
}
