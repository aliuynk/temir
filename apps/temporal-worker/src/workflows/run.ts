import type {
  DispatchTarget,
  InteractionResponsePayload,
  RunWorkflowDispatchResult,
  RunWorkflowError,
  RunWorkflowInteractionPoint,
  RunWorkflowInput,
  RunWorkflowResult,
} from '@temir/temporal-contracts';
import {
  CANCEL_RUN_SIGNAL,
  INTERACTION_REQUESTED_QUERY,
  INTERACTION_RESPONSE_SIGNAL,
  interactionResponsePayloadSchema,
} from '@temir/temporal-contracts';
import {
  ApplicationFailure,
  condition,
  defineQuery,
  defineSignal,
  proxyActivities,
  setHandler,
  upsertSearchAttributes,
  uuid4,
  workflowInfo,
} from '@temporalio/workflow';

import type { L1WebhookDispatchInput } from '../activities/l1-webhook';
import type { ModelAdapterDispatchInput } from '../activities/model-adapter';

// ─────────────────────────────────────────────────────────────────────────────
// Signals for external control
// ─────────────────────────────────────────────────────────────────────────────
/**
 * Signal to request cancellation of a running workflow.
 */
export const cancelRunSignal = defineSignal(CANCEL_RUN_SIGNAL);
export const interactionResponseSignal = defineSignal<[InteractionResponsePayload]>(
  INTERACTION_RESPONSE_SIGNAL,
);
export const activeInteractionQuery = defineQuery<Record<string, unknown> | null>(
  INTERACTION_REQUESTED_QUERY,
);

// ─────────────────────────────────────────────────────────────────────────────
// Activity Interface
// ─────────────────────────────────────────────────────────────────────────────
interface RunActivities {
  markRunAsRunning(input: RunWorkflowInput): Promise<void>;
  emitInteractionRequest(args: {
    runId: string;
    tenantId: string;
    interactionId: string;
    interactionName: string;
    prompt: string;
    context: Record<string, unknown> | null;
    inputsSchema: RunWorkflowInteractionPoint['inputs'];
    dynamicOptions?: Record<string, unknown[]> | null;
    priority: 'low' | 'normal' | 'high' | 'critical';
    requiresApproval: boolean;
    sequence: number;
    deadline: string;
    traceContext?: Record<string, string>;
  }): Promise<void>;
  markInteractionTimedOut(args: {
    runId: string;
    tenantId: string;
    interactionId: string;
    resumeStatus?: 'running';
    traceContext?: Record<string, string>;
  }): Promise<void>;
  dispatchRun(input: RunWorkflowInput): Promise<
    | {
        status: 'succeeded';
        outputs: Record<string, unknown>;
        receiptId?: string;
        receiptUrl?: string;
        hostId?: string;
      }
    | {
        status: 'failed';
        error: RunWorkflowError;
      }
  >;
  dispatchNativeContainer(input: RunWorkflowInput): Promise<RunWorkflowDispatchResult>;
  finalizeRun(args: {
    runId: string;
    status: 'succeeded' | 'failed' | 'cancelled' | 'refunded';
    error?: RunWorkflowError | null;
    outputs?: Record<string, unknown>;
    receiptId?: string | null;
    hostId?: string | null;
    platformCostMinor?: number | null;
    traceContext?: Record<string, string>;
  }): Promise<void>;
}

/**
 * L1 webhook activities interface.
 */
interface L1WebhookActivities {
  dispatchL1Webhook(input: L1WebhookDispatchInput): Promise<RunWorkflowDispatchResult>;
}

/**
 * Model adapter activities interface.
 * Dispatches runs through the Universal Model Adapter protocol.
 */
interface ModelAdapterActivities {
  dispatchModelAdapter(input: ModelAdapterDispatchInput): Promise<RunWorkflowDispatchResult>;
}

// ─────────────────────────────────────────────────────────────────────────────
// Activity Configuration with Retry Policies
// ─────────────────────────────────────────────────────────────────────────────

/**
 * Short activities (status transitions, finalization).
 * Fast timeout with limited retries for idempotent operations.
 */
const shortActivities = proxyActivities<Pick<RunActivities, 'markRunAsRunning' | 'finalizeRun'>>({
  startToCloseTimeout: '30s',
  retry: {
    initialInterval: '1s',
    backoffCoefficient: 2,
    maximumInterval: '10s',
    maximumAttempts: 5,
    nonRetryableErrorTypes: ['BadRequest', 'NotFound'],
  },
});

const interactionActivities = proxyActivities<
  Pick<RunActivities, 'emitInteractionRequest' | 'markInteractionTimedOut'>
>({
  startToCloseTimeout: '30s',
  retry: {
    initialInterval: '1s',
    backoffCoefficient: 2,
    maximumInterval: '10s',
    maximumAttempts: 5,
    nonRetryableErrorTypes: ['BadRequest', 'NotFound'],
  },
});

/**
 * Long-running dispatch activity for L2/L3 (Host Agent).
 * Extended timeout with heartbeats for host agent calls.
 *
 * Timeout Hierarchy (aligned with HOST_AGENT_TIMEOUT_MS=45s):
 * - startToCloseTimeout: 3m (allows for host timeout + network latency + retries)
 * - heartbeatTimeout: 60s (must be > HOST_AGENT_TIMEOUT_MS to avoid premature cancellation)
 *
 * The heartbeat interval in the activity is 15s, giving 4 heartbeats before timeout.
 */
const dispatchActivities = proxyActivities<Pick<RunActivities, 'dispatchRun'>>({
  startToCloseTimeout: '3m',
  heartbeatTimeout: '60s',
  retry: {
    initialInterval: '2s',
    backoffCoefficient: 2,
    maximumInterval: '30s',
    maximumAttempts: 3,
    // Only retry transient failures
    nonRetryableErrorTypes: [
      'BadRequest',
      'NotFound',
      'InvalidInput',
      'BudgetExceeded',
      'Unauthorized',
    ],
  },
});

/**
 * L2 native container dispatch activity.
 * Calls Host Controller which creates and monitors per-run Kubernetes Jobs.
 */
const l2NativeContainerActivities = proxyActivities<Pick<RunActivities, 'dispatchNativeContainer'>>(
  {
    startToCloseTimeout: '2h',
    heartbeatTimeout: '60s',
    retry: {
      initialInterval: '2s',
      backoffCoefficient: 2,
      maximumInterval: '30s',
      maximumAttempts: 3,
      nonRetryableErrorTypes: [
        'BadRequest',
        'NotFound',
        'InvalidInput',
        'BudgetExceeded',
        'Unauthorized',
      ],
    },
  },
);

/**
 * L1 webhook dispatch activity.
 * Calls external webhooks (n8n, OpenAI, etc.) directly.
 *
 * Timeout is dynamic based on the webhook config, but has reasonable defaults.
 * Uses heartbeats for long-running webhooks.
 */
const l1WebhookActivities = proxyActivities<L1WebhookActivities>({
  startToCloseTimeout: '5m', // Maximum supported webhook timeout
  heartbeatTimeout: '60s',
  retry: {
    initialInterval: '2s',
    backoffCoefficient: 2,
    maximumInterval: '30s',
    maximumAttempts: 3,
    nonRetryableErrorTypes: [
      'BadRequest',
      'NotFound',
      'InvalidInput',
      'BudgetExceeded',
      'Unauthorized',
      'webhook_http_error', // 4xx errors are not retryable
    ],
  },
});

/**
 * Model adapter dispatch activity.
 * Invokes AI models through the Universal Model Adapter protocol.
 * Supports HTTP, streaming, async jobs, and any adapter type.
 */
const modelAdapterActivities = proxyActivities<ModelAdapterActivities>({
  startToCloseTimeout: '1h',
  heartbeatTimeout: '60s',
  retry: {
    initialInterval: '2s',
    backoffCoefficient: 2,
    maximumInterval: '30s',
    maximumAttempts: 3,
    nonRetryableErrorTypes: [
      'BadRequest',
      'NotFound',
      'InvalidInput',
      'BudgetExceeded',
      'Unauthorized',
      'adapter_error',
    ],
  },
});

// ─────────────────────────────────────────────────────────────────────────────
// Retry Logic with Backoff
// ─────────────────────────────────────────────────────────────────────────────

interface DispatchAttemptResult {
  success: boolean;
  result?: RunWorkflowDispatchResult & { hostId?: string };
  error?: RunWorkflowError;
  retryable: boolean;
}

/**
 * Route dispatch to appropriate activity based on execution level.
 *
 * L1 (external_webhook): Calls webhook directly via l1WebhookActivities
 * L2/L3 (native_container, byoh): Calls Host Agent via dispatchActivities
 */
async function attemptDispatch(input: RunWorkflowInput): Promise<DispatchAttemptResult> {
  try {
    const dispatchTarget = input.dispatchTarget;

    let result: RunWorkflowDispatchResult;

    // Route based on dispatch target type (including model adapter path)
    const adapterConfig = (input as Record<string, unknown>).adapterConfig as
      | ModelAdapterDispatchInput['adapterConfig']
      | undefined;

    if (adapterConfig) {
      result = await modelAdapterActivities.dispatchModelAdapter({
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
        metadata: input.metadata,
        runToken: input.runToken,
        traceContext: input.traceContext,
        adapterConfig,
        budgetCeilingMinor: input.priceMinor * 5,
      });
    } else if (dispatchTarget?.type === 'external_webhook') {
      // L1: Call external webhook directly
      result = await l1WebhookActivities.dispatchL1Webhook({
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
        metadata: input.metadata,
        runToken: input.runToken,
        traceContext: input.traceContext,
        dispatchTarget: dispatchTarget as DispatchTarget & { type: 'external_webhook' },
      });
    } else if (dispatchTarget?.type === 'native_container') {
      // L2: Platform native container execution via Host Controller
      result = await l2NativeContainerActivities.dispatchNativeContainer(input);
    } else if (dispatchTarget?.type === 'byoh') {
      // BYOH: Not yet implemented; fall back to legacy host-agent path for now.
      result = await dispatchActivities.dispatchRun(input);
    } else {
      // Fallback: Use legacy Host Agent path (for backwards compatibility)
      // This handles cases where dispatchTarget is not set (legacy runs)
      result = await dispatchActivities.dispatchRun(input);
    }

    if (result.status === 'succeeded') {
      return {
        success: true,
        result: result as RunWorkflowDispatchResult & { hostId?: string },
        retryable: false,
      };
    }

    return {
      success: false,
      error: result.error,
      retryable: result.error.retryable ?? false,
    };
  } catch (error) {
    // Handle Temporal-level failures (timeouts, activity failures)
    const message = error instanceof Error ? error.message : 'Unknown dispatch error';
    return {
      success: false,
      error: {
        reason: 'dispatch_failure',
        message,
        retryable: true,
      },
      retryable: true,
    };
  }
}

/**
 * Dispatch with application-level retry and exponential backoff.
 *
 * This is on top of Temporal's built-in activity retry to handle
 * application-level retryable errors (e.g., host busy, rate limits).
 */
async function dispatchWithRetry(
  input: RunWorkflowInput,
  isCancelled: () => boolean,
): Promise<
  | {
      status: 'succeeded';
      outputs: Record<string, unknown>;
      receiptId?: string;
      receiptUrl?: string;
      hostId?: string;
      durationMs?: number;
      platformCostMinor?: number;
      resourceUsage?: {
        cpuSecondsUsed: number;
        memoryMbSecondsUsed: number;
        gpuSecondsUsed?: number;
      };
    }
  | {
      status: 'failed';
      error: RunWorkflowError;
      platformCostMinor?: number;
    }
  | {
      status: 'cancelled';
    }
> {
  const maxAttempts = 3;
  const initialDelayMs = 5_000;
  const maxDelayMs = 30_000;

  for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
    // Check for cancellation before each attempt
    if (isCancelled()) {
      return { status: 'cancelled' };
    }

    const attemptResult = await attemptDispatch(input);

    if (attemptResult.success && attemptResult.result?.status === 'succeeded') {
      return {
        status: 'succeeded',
        outputs: attemptResult.result.outputs ?? {},
        receiptId: attemptResult.result.receiptId,
        receiptUrl: attemptResult.result.receiptUrl,
        hostId: attemptResult.result.hostId,
        durationMs: attemptResult.result.durationMs,
        platformCostMinor: attemptResult.result.platformCostMinor,
        resourceUsage: attemptResult.result.resourceUsage,
      };
    }

    // Check if we should retry
    if (!attemptResult.retryable || attempt >= maxAttempts) {
      return {
        status: 'failed',
        error: attemptResult.error ?? {
          reason: 'unknown_error',
          message: 'Dispatch failed without error details',
        },
        platformCostMinor: attemptResult.result?.platformCostMinor,
      };
    }

    // Exponential backoff with jitter
    const baseDelay = Math.min(initialDelayMs * 2 ** (attempt - 1), maxDelayMs);
    const jitter = Math.random() * 0.2 * baseDelay; // ±10% jitter
    const delay = Math.floor(baseDelay + jitter);

    // Wait, but check for cancellation
    const cancelled = await condition(() => isCancelled(), delay);
    if (cancelled) {
      return { status: 'cancelled' };
    }
  }

  return {
    status: 'failed',
    error: {
      reason: 'workflow_failure',
      message: 'Dispatch attempts exhausted without success',
    },
  };
}

interface ResolvedInteractionRecord {
  interactionId: string;
  interactionName: string;
  action: 'respond' | 'skip' | 'abort';
  data: Record<string, unknown>;
  responderType: 'human' | 'agent' | 'system';
  responderId: string;
  message?: string;
  source: 'response' | 'timeout';
}

function buildPrompt(point: RunWorkflowInteractionPoint): string {
  return point.label ?? point.description ?? point.name;
}

function buildDefaultInteractionData(point: RunWorkflowInteractionPoint): Record<string, unknown> {
  const data: Record<string, unknown> = {};

  for (const input of point.inputs) {
    if ('default' in input && input.default !== undefined) {
      data[input.name] = input.default;
      continue;
    }

    if (point.timeout_action === 'auto_approve' && input.type === 'boolean') {
      const normalized = input.name.toLowerCase();
      if (normalized === 'approved' || normalized.endsWith('_approved')) {
        data[input.name] = true;
        continue;
      }
    }

    const required = 'required' in input ? input.required !== false : false;
    if (required) {
      throw ApplicationFailure.nonRetryable(
        `Interaction ${point.name} timed out and has no defaults for required input ${input.name}`,
        'InteractionTimeoutDefaultsUnavailable',
      );
    }
  }

  return data;
}

function withInteractionMetadata(
  metadata: Record<string, unknown> | undefined,
  interactions: ResolvedInteractionRecord[],
): Record<string, unknown> | undefined {
  if (interactions.length === 0) {
    return metadata;
  }

  const nextMetadata = { ...(metadata ?? {}) };
  const existingTemir =
    nextMetadata.temir && typeof nextMetadata.temir === 'object' && !Array.isArray(nextMetadata.temir)
      ? (nextMetadata.temir as Record<string, unknown>)
      : {};

  nextMetadata.temir = {
    ...existingTemir,
    interactionResponses: interactions.map((interaction) => ({
      interactionId: interaction.interactionId,
      interactionName: interaction.interactionName,
      action: interaction.action,
      data: interaction.data,
      responderType: interaction.responderType,
      responderId: interaction.responderId,
      message: interaction.message,
      source: interaction.source,
    })),
  };

  return nextMetadata;
}

async function resolveDeclaredInteractions(
  input: RunWorkflowInput,
  isCancelled: () => boolean,
): Promise<
  | { type: 'continue'; metadata: Record<string, unknown> | undefined }
  | { type: 'cancelled'; message: string }
> {
  const declaredInteractions = (input.interactions ?? []).filter((point) => point.trigger === 'always');
  if (declaredInteractions.length === 0) {
    return { type: 'continue', metadata: input.metadata };
  }

  let activeInteraction: Record<string, unknown> | null = null;
  let responsePayload: InteractionResponsePayload | null = null;
  let sequence = 0;
  const resolved: ResolvedInteractionRecord[] = [];

  setHandler(activeInteractionQuery, () => activeInteraction);
  setHandler(interactionResponseSignal, (payload) => {
    const parsed = interactionResponsePayloadSchema.parse(payload);
    if (
      activeInteraction &&
      typeof activeInteraction.interactionId === 'string' &&
      parsed.interactionId === activeInteraction.interactionId
    ) {
      responsePayload = parsed;
    }
  });

  for (const point of declaredInteractions) {
    sequence += 1;

    const interactionId = `int_${uuid4()}`;
    const deadline = new Date(Date.now() + point.timeout_seconds * 1000).toISOString();
    activeInteraction = {
      interactionId,
      interactionName: point.name,
      prompt: buildPrompt(point),
      context: {
        helper: {
          id: input.helperId,
          version: input.helperVersion,
        },
        runInputs: input.inputs,
      },
      inputs: point.inputs,
      priority: point.priority,
      responder: point.responder,
      requiresApproval: point.requires_approval,
      deadline,
      sequence,
    };
    responsePayload = null;

    await interactionActivities.emitInteractionRequest({
      runId: input.runId,
      tenantId: input.tenantId,
      interactionId,
      interactionName: point.name,
      prompt: buildPrompt(point),
      context: activeInteraction.context as Record<string, unknown>,
      inputsSchema: point.inputs,
      dynamicOptions: null,
      priority: point.priority,
      requiresApproval: point.requires_approval,
      sequence,
      deadline,
      traceContext: input.traceContext,
    });

    const completed = await condition(
      () => isCancelled() || responsePayload !== null,
      point.timeout_seconds * 1000,
    );

    if (isCancelled()) {
      activeInteraction = null;
      return { type: 'cancelled', message: 'Run cancelled while awaiting interaction' };
    }

    if (!completed || !responsePayload) {
      switch (point.timeout_action) {
        case 'skip':
          await interactionActivities.markInteractionTimedOut({
            runId: input.runId,
            tenantId: input.tenantId,
            interactionId,
            resumeStatus: 'running',
            traceContext: input.traceContext,
          });
          resolved.push({
            interactionId,
            interactionName: point.name,
            action: 'skip',
            data: {},
            responderType: 'system',
            responderId: 'workflow_timeout',
            source: 'timeout',
            message: 'Timed out and skipped',
          });
          break;
        case 'use_defaults':
        case 'auto_approve': {
          await interactionActivities.markInteractionTimedOut({
            runId: input.runId,
            tenantId: input.tenantId,
            interactionId,
            resumeStatus: 'running',
            traceContext: input.traceContext,
          });
          resolved.push({
            interactionId,
            interactionName: point.name,
            action: 'respond',
            data: buildDefaultInteractionData(point),
            responderType: 'system',
            responderId: 'workflow_timeout',
            source: 'timeout',
            message:
              point.timeout_action === 'auto_approve'
                ? 'Timed out and auto-approved'
                : 'Timed out and applied defaults',
          });
          break;
        }
        case 'fail':
        default:
          await interactionActivities.markInteractionTimedOut({
            runId: input.runId,
            tenantId: input.tenantId,
            interactionId,
            traceContext: input.traceContext,
          });
          throw ApplicationFailure.nonRetryable(
            `Interaction ${point.name} timed out`,
            'InteractionTimedOut',
          );
      }

      activeInteraction = null;
      continue;
    }

    const resolvedResponse = responsePayload as InteractionResponsePayload;

    if (resolvedResponse.action === 'abort') {
      activeInteraction = null;
      return { type: 'cancelled', message: `Interaction ${point.name} aborted the run` };
    }

    resolved.push({
      interactionId,
      interactionName: point.name,
      action: resolvedResponse.action,
      data: resolvedResponse.action === 'respond' ? (resolvedResponse.data ?? {}) : {},
      responderType: resolvedResponse.responderType,
      responderId: resolvedResponse.responderId,
      message: resolvedResponse.message,
      source: 'response',
    });
    activeInteraction = null;
  }

  return {
    type: 'continue',
    metadata: withInteractionMetadata(input.metadata, resolved),
  };
}

// ─────────────────────────────────────────────────────────────────────────────
// Main Workflow
// ─────────────────────────────────────────────────────────────────────────────

/**
 * Run Orchestrator Workflow
 *
 * Orchestrates a helper run from dispatch through to completion.
 *
 * ## Lifecycle
 *
 * 1. Mark run as "running" in the control plane
 * 2. Dispatch to host agent with retry and exponential backoff
 * 3. Finalize run status (succeeded/failed/cancelled)
 *
 * ## Cancellation
 *
 * Supports graceful cancellation via the `cancelRun` signal. When cancelled:
 * - Current dispatch attempt is allowed to complete or timeout
 * - Run is marked as "cancelled" in the control plane
 *
 * ## Retry Behavior
 *
 * - Status transitions: 5 attempts, 1s-10s backoff
 * - Dispatch: 3 attempts, 2s-30s backoff + application retry
 * - Non-retryable: BadRequest, NotFound, InvalidInput, BudgetExceeded
 *
 * ## Observability
 *
 * - Workflow ID follows pattern: `run:{runId}`
 * - Activities emit heartbeats for long-running operations
 * - All errors include structured context for debugging
 */
export async function runOrchestratorWorkflow(input: RunWorkflowInput): Promise<RunWorkflowResult> {
  // Cancellation state
  let cancelRequested = false;

  // Set up cancellation signal handler
  setHandler(cancelRunSignal, () => {
    cancelRequested = true;
  });

  const isCancelled = () => cancelRequested;

  // Get workflow info for logging context
  const { workflowId, runId: temporalRunId } = workflowInfo();

  // Set searchable attributes for operational visibility.
  // These enable filtering workflows by tenant, helper, surface in Temporal UI and queries.
  // NOTE: Requires these custom search attributes to be registered in Temporal server:
  //   temporal operator search-attribute create --name TemirRunId --type Keyword
  //   temporal operator search-attribute create --name TemirTenantId --type Keyword
  //   temporal operator search-attribute create --name TemirHelperId --type Keyword
  //   temporal operator search-attribute create --name TemirSurface --type Keyword
  //   temporal operator search-attribute create --name TemirInstallId --type Keyword
  if (input.enableSearchAttributes) {
    upsertSearchAttributes({
      TemirRunId: [input.runId],
      TemirTenantId: [input.tenantId],
      TemirHelperId: [input.helperId],
      TemirSurface: [input.surface],
      TemirInstallId: [input.installId],
    });
  }

  try {
    // Step 1: Mark run as running
    await shortActivities.markRunAsRunning(input);

    // Check for early cancellation
    if (isCancelled()) {
      await shortActivities.finalizeRun({
        runId: input.runId,
        status: 'cancelled',
        error: { reason: 'cancelled', message: 'Run cancelled before dispatch' },
        traceContext: input.traceContext,
      });
      return {
        runId: input.runId,
        status: 'failed',
        error: { reason: 'cancelled', message: 'Run cancelled before dispatch' },
      };
    }

    // Step 1b: Resolve declared interaction points before dispatch.
    const interactionResolution = await resolveDeclaredInteractions(input, isCancelled);
    if (interactionResolution.type === 'cancelled') {
      await shortActivities.finalizeRun({
        runId: input.runId,
        status: 'cancelled',
        error: { reason: 'cancelled', message: interactionResolution.message },
        traceContext: input.traceContext,
      });
      return {
        runId: input.runId,
        status: 'failed',
        error: { reason: 'cancelled', message: interactionResolution.message },
      };
    }

    const dispatchInput: RunWorkflowInput = {
      ...input,
      metadata: interactionResolution.metadata,
    };

    // Step 2: Dispatch to host with retry
    const dispatchResult = await dispatchWithRetry(dispatchInput, isCancelled);

    // Step 3: Handle result
    if (dispatchResult.status === 'cancelled') {
      await shortActivities.finalizeRun({
        runId: input.runId,
        status: 'cancelled',
        error: { reason: 'cancelled', message: 'Run cancelled during dispatch' },
        traceContext: input.traceContext,
      });
      return {
        runId: input.runId,
        status: 'failed',
        error: { reason: 'cancelled', message: 'Run cancelled during dispatch' },
      };
    }

    if (dispatchResult.status === 'succeeded') {
      await shortActivities.finalizeRun({
        runId: input.runId,
        status: 'succeeded',
        outputs: dispatchResult.outputs,
        receiptId: dispatchResult.receiptId,
        hostId: dispatchResult.hostId ?? null,
        platformCostMinor: dispatchResult.platformCostMinor ?? null,
        traceContext: input.traceContext,
      });

      return {
        runId: input.runId,
        status: 'succeeded',
        outputs: dispatchResult.outputs,
        receiptId: dispatchResult.receiptId,
        receiptUrl: dispatchResult.receiptUrl,
      };
    }

    // Failed
    await shortActivities.finalizeRun({
      runId: input.runId,
      status: 'failed',
      error: dispatchResult.error,
      traceContext: input.traceContext,
    });

    return {
      runId: input.runId,
      status: 'failed',
      error: dispatchResult.error,
    };
  } catch (error) {
    // Unexpected workflow-level failure
    const runError: RunWorkflowError = {
      reason: 'workflow_failure',
      message: error instanceof Error ? error.message : 'Unknown workflow error',
      details: {
        workflowId,
        temporalRunId,
      },
    };

    // Best-effort finalization
    try {
      await shortActivities.finalizeRun({
        runId: input.runId,
        status: 'failed',
        error: runError,
        traceContext: input.traceContext,
      });
    } catch {
      // Log but don't mask the original error
      // The control plane will eventually detect orphaned runs
    }

    // Re-throw as ApplicationFailure for Temporal visibility
    throw ApplicationFailure.nonRetryable(runError.message, 'WorkflowFailure', runError);
  }
}
