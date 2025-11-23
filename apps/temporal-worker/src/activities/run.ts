import type {
  RunWorkflowDispatchResult,
  RunWorkflowError,
  RunWorkflowInput,
} from '@ac/temporal-contracts';

import { runWorkflowDispatchResultSchema } from '@ac/temporal-contracts';
import { withRun } from '../observability/logger';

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

  const url = `${API_BASE_URL}/v1/internal/runs/${runId}/transition`;
  console.log(`[Worker] calling transition URL: ${url}`);
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 10000); // 10s timeout

  try {
    const response = await fetch(url, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        'x-ac-internal-token': INTERNAL_TOKEN,
        'x-ac-run-id': runId,
      },
      body: JSON.stringify(payload),
      signal: controller.signal,
    });
    clearTimeout(timeout);

    if (!response.ok) {
      const text = await response.text();
      throw new Error(`Failed to transition run ${runId} (status=${response.status}): ${text}`);
    }
  } catch (error) {
    clearTimeout(timeout);
    throw error;
  }
}

export async function markRunAsRunning(input: RunWorkflowInput): Promise<void> {
  const log = withRun(input);
  log.info({ status: 'running' }, 'Marking run as running');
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
  const log = withRun({
    runId: args.runId,
    installId: '',
    helperId: '',
    helperVersion: '',
    surface: '',
    tenantId: '',
    priceMinor: 0,
    currency: 'USD',
    source: 'n/a',
    inputs: {},
    runToken: '',
  });

  log.info(
    { status: args.status, error: args.error, receiptId: args.receiptId, hostId: args.hostId },
    'Finalizing run',
  );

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
  const log = withRun(input);
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), HOST_AGENT_TIMEOUT_MS);
  const url = `${HOST_AGENT_URL.replace(/\/$/, '')}/runs`;

  log.info({ host: url }, 'Dispatching run to host agent');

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
      log.warn({ status: response.status, body: rawBody }, 'Host agent returned non-200');
      return buildDispatchError('host_error', `Host agent responded with ${response.status}`, {
        responseBody: rawBody,
      });
    }

    let json: HostDispatchResponse;
    try {
      json = rawBody ? (JSON.parse(rawBody) as HostDispatchResponse) : { status: 'ok' };
    } catch (parseError) {
      log.error(
        { err: parseError, rawBody },
        'Failed to parse host agent response JSON for run dispatch',
      );
      return buildDispatchError('host_error', 'Host agent returned invalid JSON', {
        responseBody: rawBody,
        parseMessage: (parseError as Error).message,
      });
    }

    const result = toDispatchResult(input.runId, json);
    log.info({ status: result.status, hostId: json.hostId }, 'Host dispatch completed');
    return result;
  } catch (error) {
    if ((error as Error).name === 'AbortError') {
      log.error({ timeoutMs: HOST_AGENT_TIMEOUT_MS }, 'Host agent request timed out');
      return buildDispatchError('host_timeout', 'Host agent request timed out');
    }

    log.error({ err: error }, 'Host agent request failed');
    return buildDispatchError('host_unreachable', 'Failed to reach host agent', {
      message: (error as Error).message,
    });
  } finally {
    clearTimeout(timeout);
  }
}
