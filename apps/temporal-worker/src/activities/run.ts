import type {
  RunWorkflowInteractionPoint,
  RunWorkflowDispatchResult,
  RunWorkflowError,
  InteractionRequestPayload,
  RunWorkflowInput,
} from '@temir/temporal-contracts';
import { runWorkflowDispatchResultSchema } from '@temir/temporal-contracts';
import { Context } from '@temporalio/activity';

import { getInternalApiToken } from '../config/internal-token';
import { bindRunCorrelation } from '../observability/correlation';
import { withRun } from '../observability/logger';
import {
  injectActiveTraceContext,
  type TraceContextCarrier,
  withTraceContext,
} from '../observability/trace-context';

const API_BASE_URL = process.env.RUNS_API_BASE_URL ?? 'http://localhost:4000';
const INTERNAL_TOKEN = getInternalApiToken('temporal-worker/run');
const HOST_AGENT_URL = process.env.HOST_AGENT_URL ?? 'http://localhost:4200';
const HOST_AGENT_TIMEOUT_MS = Number(process.env.HOST_AGENT_TIMEOUT_MS ?? '45000');
// Heartbeat interval must allow multiple heartbeats before the 60s heartbeatTimeout.
// With 15s interval, we get 4 heartbeats before timeout, providing good cancellation detection.
const HEARTBEAT_INTERVAL_MS = 15_000; // 15 seconds

async function postTransition(
  runId: string,
  payload: {
    status: string;
    error?: RunWorkflowError | null;
    outputs?: Record<string, unknown>;
    receiptId?: string | null;
    hostId?: string | null;
    platformCostMinor?: number | null;
  },
  traceContext?: TraceContextCarrier,
): Promise<void> {
  const url = `${API_BASE_URL}/v1/internal/runs/${runId}/transition`;
  withRun({ runId }).debug({ url }, 'Calling run transition');
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 10000); // 10s timeout

  try {
    const headers: Record<string, string> = {
      'content-type': 'application/json',
      'x-temir-internal-token': INTERNAL_TOKEN,
      'x-temir-run-id': runId,
    };

    const response = await withTraceContext(traceContext, async () => {
      injectActiveTraceContext(headers);
      return await fetch(url, {
        method: 'POST',
        headers,
        body: JSON.stringify(payload),
        signal: controller.signal,
      });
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

async function postInteractionRequest(
  runId: string,
  payload: {
    interactionId: string;
    tenantId: string;
    interactionName: string;
    prompt: string;
    context: Record<string, unknown> | null;
    inputsSchema: RunWorkflowInteractionPoint['inputs'];
    dynamicOptions: Record<string, unknown[]> | null;
    priority: InteractionRequestPayload['priority'];
    requiresApproval: boolean;
    sequence: number;
    deadline: string;
  },
  traceContext?: TraceContextCarrier,
): Promise<void> {
  const url = `${API_BASE_URL}/v1/internal/runs/${runId}/interactions/request`;
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 10000);

  try {
    const headers: Record<string, string> = {
      'content-type': 'application/json',
      'x-temir-internal-token': INTERNAL_TOKEN,
      'x-temir-run-id': runId,
    };

    const response = await withTraceContext(traceContext, async () => {
      injectActiveTraceContext(headers);
      return await fetch(url, {
        method: 'POST',
        headers,
        body: JSON.stringify(payload),
        signal: controller.signal,
      });
    });
    clearTimeout(timeout);

    if (!response.ok) {
      const text = await response.text();
      throw new Error(
        `Failed to create interaction request for ${runId} (status=${response.status}): ${text}`,
      );
    }
  } catch (error) {
    clearTimeout(timeout);
    throw error;
  }
}

async function postInteractionTimeout(
  runId: string,
  interactionId: string,
  payload: {
    tenantId: string;
    resumeStatus?: 'running';
  },
  traceContext?: TraceContextCarrier,
): Promise<void> {
  const url = `${API_BASE_URL}/v1/internal/runs/${runId}/interactions/${interactionId}/timeout`;
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 10000);

  try {
    const headers: Record<string, string> = {
      'content-type': 'application/json',
      'x-temir-internal-token': INTERNAL_TOKEN,
      'x-temir-run-id': runId,
    };

    const response = await withTraceContext(traceContext, async () => {
      injectActiveTraceContext(headers);
      return await fetch(url, {
        method: 'POST',
        headers,
        body: JSON.stringify(payload),
        signal: controller.signal,
      });
    });
    clearTimeout(timeout);

    if (!response.ok) {
      const text = await response.text();
      throw new Error(
        `Failed to mark interaction timeout for ${runId}/${interactionId} (status=${response.status}): ${text}`,
      );
    }
  } catch (error) {
    clearTimeout(timeout);
    throw error;
  }
}

export async function markRunAsRunning(input: RunWorkflowInput): Promise<void> {
  bindRunCorrelation(input);
  const log = withRun(input);
  log.info({ status: 'running' }, 'Marking run as running');
  await postTransition(input.runId, { status: 'running' }, input.traceContext);
}

export interface FinalizeRunArgs {
  runId: string;
  status: 'succeeded' | 'failed' | 'cancelled' | 'refunded';
  error?: RunWorkflowError | null;
  outputs?: Record<string, unknown>;
  receiptId?: string | null;
  hostId?: string | null;
  platformCostMinor?: number | null;
  traceContext?: TraceContextCarrier;
}

export async function finalizeRun(args: FinalizeRunArgs): Promise<void> {
  bindRunCorrelation({ runId: args.runId, hostId: args.hostId ?? undefined });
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

  await postTransition(
    args.runId,
    {
      status: args.status,
      error: args.error ?? null,
      outputs: args.outputs,
      receiptId: args.receiptId,
      hostId: args.hostId,
      platformCostMinor: args.platformCostMinor ?? null,
    },
    args.traceContext,
  );
}

export interface EmitInteractionRequestArgs {
  runId: string;
  tenantId: string;
  interactionId: string;
  interactionName: string;
  prompt: string;
  context: Record<string, unknown> | null;
  inputsSchema: RunWorkflowInteractionPoint['inputs'];
  dynamicOptions?: Record<string, unknown[]> | null;
  priority: InteractionRequestPayload['priority'];
  requiresApproval: boolean;
  sequence: number;
  deadline: string;
  traceContext?: TraceContextCarrier;
}

export async function emitInteractionRequest(args: EmitInteractionRequestArgs): Promise<void> {
  bindRunCorrelation({ runId: args.runId, tenantId: args.tenantId });
  withRun({
    runId: args.runId,
    installId: '',
    helperId: '',
    helperVersion: '',
    surface: '',
    tenantId: args.tenantId,
    priceMinor: 0,
    currency: 'USD',
    source: 'n/a',
    inputs: {},
    runToken: '',
  }).info(
    { interactionId: args.interactionId, interactionName: args.interactionName, sequence: args.sequence },
    'Emitting interaction request',
  );

  await postInteractionRequest(
    args.runId,
    {
      interactionId: args.interactionId,
      tenantId: args.tenantId,
      interactionName: args.interactionName,
      prompt: args.prompt,
      context: args.context,
      inputsSchema: args.inputsSchema,
      dynamicOptions: args.dynamicOptions ?? null,
      priority: args.priority,
      requiresApproval: args.requiresApproval,
      sequence: args.sequence,
      deadline: args.deadline,
    },
    args.traceContext,
  );
}

export async function markInteractionTimedOut(args: {
  runId: string;
  tenantId: string;
  interactionId: string;
  resumeStatus?: 'running';
  traceContext?: TraceContextCarrier;
}): Promise<void> {
  bindRunCorrelation({ runId: args.runId, tenantId: args.tenantId });
  withRun({
    runId: args.runId,
    installId: '',
    helperId: '',
    helperVersion: '',
    surface: '',
    tenantId: args.tenantId,
    priceMinor: 0,
    currency: 'USD',
    source: 'n/a',
    inputs: {},
    runToken: '',
  }).warn(
    { interactionId: args.interactionId, resumeStatus: args.resumeStatus ?? null },
    'Interaction timed out',
  );

  await postInteractionTimeout(
    args.runId,
    args.interactionId,
    {
      tenantId: args.tenantId,
      resumeStatus: args.resumeStatus,
    },
    args.traceContext,
  );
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

/**
 * Dispatch run to host agent.
 *
 * This activity:
 * 1. Sends heartbeats while waiting for host response
 * 2. Respects activity cancellation via AbortController
 * 3. Validates host response against schema
 *
 * Heartbeats are sent every 10 seconds to:
 * - Keep the activity alive during long host operations
 * - Enable quick cancellation detection by the workflow
 * - Provide visibility into activity progress
 */
export async function dispatchRun(input: RunWorkflowInput): Promise<RunWorkflowDispatchResult> {
  bindRunCorrelation(input);
  const log = withRun(input);
  const controller = new AbortController();
  const url = `${HOST_AGENT_URL.replace(/\/$/, '')}/runs`;

  // Set up heartbeat interval
  let heartbeatCount = 0;
  const heartbeatInterval = setInterval(() => {
    heartbeatCount += 1;
    try {
      // Send heartbeat with progress info
      Context.current().heartbeat({
        runId: input.runId,
        stage: 'dispatching',
        heartbeats: heartbeatCount,
        elapsedMs: heartbeatCount * HEARTBEAT_INTERVAL_MS,
      });
      log.debug({ heartbeats: heartbeatCount }, 'Activity heartbeat sent');
    } catch (error) {
      // If heartbeat fails, activity may have been cancelled
      log.warn({ err: error }, 'Heartbeat failed - activity may be cancelled');
      controller.abort();
    }
  }, HEARTBEAT_INTERVAL_MS);

  // Set up timeout
  const timeout = setTimeout(() => {
    log.warn({ timeoutMs: HOST_AGENT_TIMEOUT_MS }, 'Host agent request timing out');
    controller.abort();
  }, HOST_AGENT_TIMEOUT_MS);

  log.info({ host: url }, 'Dispatching run to host agent');

  try {
    // Check for cancellation before starting
    Context.current().heartbeat({ runId: input.runId, stage: 'starting' });

    // Build headers with trace context for distributed tracing.
    // The traceparent header enables correlation across API → Temporal → Host Agent.
    const headers: Record<string, string> = {
      'content-type': 'application/json',
      'x-temir-run-id': input.runId,
      'x-temir-install-id': input.installId,
      'x-temir-helper-id': input.helperId,
      'x-temir-run-token': input.runToken,
    };

    const response = await withTraceContext(input.traceContext, async () => {
      injectActiveTraceContext(headers);
      return await fetch(url, {
        method: 'POST',
        headers,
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
    });

    // Heartbeat after response received
    Context.current().heartbeat({ runId: input.runId, stage: 'response_received' });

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
    log.info(
      { status: result.status, hostId: json.hostId, heartbeats: heartbeatCount },
      'Host dispatch completed',
    );
    return result;
  } catch (error) {
    if ((error as Error).name === 'AbortError') {
      log.error({ timeoutMs: HOST_AGENT_TIMEOUT_MS }, 'Host agent request timed out or cancelled');
      return buildDispatchError('host_timeout', 'Host agent request timed out');
    }

    log.error({ err: error }, 'Host agent request failed');
    return buildDispatchError('host_unreachable', 'Failed to reach host agent', {
      message: (error as Error).message,
    });
  } finally {
    clearInterval(heartbeatInterval);
    clearTimeout(timeout);
  }
}
