import { proxyActivities, sleep } from '@temporalio/workflow';

import type {
  RunWorkflowDispatchResult,
  RunWorkflowError,
  RunWorkflowInput,
  RunWorkflowResult,
} from '@ac/temporal-contracts';

interface RunActivities {
  markRunAsRunning(input: RunWorkflowInput): Promise<void>;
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
  finalizeRun(args: {
    runId: string;
    status: 'succeeded' | 'failed' | 'cancelled' | 'refunded';
    error?: RunWorkflowError | null;
    outputs?: Record<string, unknown>;
    receiptId?: string | null;
    hostId?: string | null;
  }): Promise<void>;
}

const activities = proxyActivities<RunActivities>({
  startToCloseTimeout: '2 minutes',
});

async function dispatchWithRetry(input: RunWorkflowInput): Promise<
  | {
      status: 'succeeded';
      outputs: Record<string, unknown>;
      receiptId?: string;
      receiptUrl?: string;
    }
  | {
      status: 'failed';
      error: RunWorkflowError;
    }
> {
  const maxAttempts = 3;
  const initialDelayMs = 5_000;

  for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
    const result = await activities.dispatchRun(input);
    if (result.status === 'failed') {
      if (result.error.retryable && attempt < maxAttempts) {
        const delay = initialDelayMs * 2 ** (attempt - 1);
        await sleep(delay);
        continue;
      }
      return result;
    }
    return result;
  }

  return {
    status: 'failed',
    error: {
      reason: 'workflow_failure',
      message: 'Dispatch attempts exhausted without success',
    },
  };
}

export async function runOrchestratorWorkflow(input: RunWorkflowInput): Promise<RunWorkflowResult> {
  await activities.markRunAsRunning(input);

  try {
    const dispatchResult = await dispatchWithRetry(input);

    if (dispatchResult.status === 'succeeded') {
      const hostAwareResult = dispatchResult as RunWorkflowDispatchResult & { hostId?: string };
      await activities.finalizeRun({
        runId: input.runId,
        status: 'succeeded',
        outputs: dispatchResult.outputs,
        receiptId: dispatchResult.receiptId,
        hostId: hostAwareResult.hostId ?? null,
      });
      return {
        runId: input.runId,
        status: 'succeeded',
        outputs: dispatchResult.outputs,
        receiptId: dispatchResult.receiptId,
        receiptUrl: dispatchResult.receiptUrl,
      };
    }

    await activities.finalizeRun({
      runId: input.runId,
      status: 'failed',
      error: dispatchResult.error,
    });
    return {
      runId: input.runId,
      status: 'failed',
      error: dispatchResult.error,
    };
  } catch (error) {
    const runError: RunWorkflowError = {
      reason: 'workflow_failure',
      message: (error as Error).message,
    };

    await activities.finalizeRun({ runId: input.runId, status: 'failed', error: runError });
    throw error;
  }
}
