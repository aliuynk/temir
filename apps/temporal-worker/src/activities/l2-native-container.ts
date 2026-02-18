import type {
  RunWorkflowDispatchResult,
  RunWorkflowError,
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
const INTERNAL_TOKEN = getInternalApiToken('temporal-worker/l2-native-container');

const HOST_CONTROLLER_POLL_INTERVAL_MS = Number(
  process.env.HOST_CONTROLLER_POLL_INTERVAL_MS ?? '2000',
);
const HEARTBEAT_INTERVAL_MS = 10_000;

const PROFILE_TIMEOUT_SECONDS: Record<
  | 'container_small'
  | 'container_medium'
  | 'container_large'
  | 'job_medium'
  | 'job_large'
  | 'gpu_small',
  number
> = {
  container_small: 60,
  container_medium: 300,
  container_large: 600,
  job_medium: 1800,
  job_large: 3600,
  gpu_small: 1800,
};

type HostControllerCreateJobResponse = {
  jobId: string;
  runId: string;
};

type HostControllerJobCompletionResult =
  | {
      runId: string;
      phase: 'succeeded';
      outputs: Record<string, unknown>;
      durationMs: number;
      platformCostMinor: number;
      resourceUsage?: {
        cpuSecondsUsed: number;
        memoryMbSecondsUsed: number;
        gpuSecondsUsed?: number;
      };
    }
  | {
      runId: string;
      phase: 'failed';
      error: { reason: string; message: string; exitCode?: number; retryable: boolean };
      durationMs: number;
      platformCostMinor: number;
    };

function buildDispatchError(
  reason: string,
  message: string,
  details?: Record<string, unknown>,
): RunWorkflowDispatchResult {
  const retryable =
    reason === 'host_controller_unreachable' ||
    reason === 'host_controller_timeout' ||
    reason === 'host_controller_error';

  return {
    status: 'failed',
    error: {
      reason,
      message,
      details,
      retryable,
    },
  };
}

function sanitizeInputsForReceipt(inputs: Record<string, unknown>): Record<string, unknown> {
  const sanitized: Record<string, unknown> = {};

  for (const [key, value] of Object.entries(inputs)) {
    if (typeof value === 'object' && value !== null && 'presigned_url' in value) {
      sanitized[key] = {
        hash: (value as { hash?: string }).hash ?? 'redacted',
        presigned_url: '[REDACTED]',
      };
    } else {
      sanitized[key] = value;
    }
  }

  return sanitized;
}

async function registerReceipt(args: {
  runId: string;
  hostId: string;
  helperId: string;
  helperVersion: string;
  tenantId: string;
  surface: string;
  inputs: Record<string, unknown>;
  outputs: Record<string, unknown>;
  priceMinor: number;
  currency: string;
  durationMs: number;
  jobId: string;
  profile: string;
  platformCostMinor: number;
  traceContext?: TraceContextCarrier;
}): Promise<{ receiptId: string }> {
  const now = new Date();
  const startTime = new Date(now.getTime() - args.durationMs);

  const receiptPayload = {
    runId: args.runId,
    hostId: args.hostId,
    json: {
      schema: 'temir.receipt.v1',
      run_id: args.runId,
      helper: { id: args.helperId, version: args.helperVersion },
      tenant_id: args.tenantId,
      surface: args.surface,
      timestamps: {
        start: startTime.toISOString(),
        end: now.toISOString(),
      },
      inputs: sanitizeInputsForReceipt(args.inputs),
      steps: [
        {
          name: 'native_container',
          system: 'kubernetes',
          duration_ms: args.durationMs,
          summary: `Kubernetes Job execution (${args.profile})`,
          metadata: {
            job_id: args.jobId,
            profile: args.profile,
            platform_cost_minor: args.platformCostMinor,
          },
        },
      ],
      result: {
        status: 'ok',
        outputs: args.outputs,
      },
      costs: {
        run_minor: args.priceMinor,
        currency: args.currency,
      },
      royalties: [],
      privacy: {
        redacted_fields: [],
      },
      host: {
        id: args.hostId,
        runtime: 'platform-k8s',
      },
    },
  };

  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    'x-temir-internal-token': INTERNAL_TOKEN,
  };

  const response = await withTraceContext(args.traceContext, async () => {
    injectActiveTraceContext(headers);
    return await fetch(`${API_BASE_URL}/v1/internal/receipts`, {
      method: 'POST',
      headers,
      body: JSON.stringify(receiptPayload),
    });
  });

  if (!response.ok) {
    const text = await response.text();
    throw new Error(`Receipt registration failed: ${response.status} - ${text}`);
  }

  const result = (await response.json()) as { receiptId?: string };
  return { receiptId: result.receiptId ?? `rcpt_${args.runId}` };
}

export async function dispatchNativeContainer(
  input: RunWorkflowInput,
): Promise<RunWorkflowDispatchResult> {
  bindRunCorrelation(input);
  const log = withRun(input);
  let createdJobId: string | null = null;

  const dispatchTarget = input.dispatchTarget;
  if (!dispatchTarget || dispatchTarget.type !== 'native_container') {
    return buildDispatchError(
      'invalid_dispatch_target',
      'dispatchTarget.type must be native_container for L2 execution',
    );
  }

  if (!input.builderTenantId) {
    return buildDispatchError(
      'invalid_builder_tenant',
      'builderTenantId is required for native container execution',
    );
  }

  const controller = new AbortController();
  let heartbeatCount = 0;

  const heartbeatInterval = setInterval(() => {
    heartbeatCount += 1;
    try {
      Context.current().heartbeat({
        runId: input.runId,
        stage: 'l2_native_container',
        heartbeats: heartbeatCount,
        elapsedMs: heartbeatCount * HEARTBEAT_INTERVAL_MS,
      });
    } catch (error) {
      log.warn({ err: error }, 'Heartbeat failed - activity may be cancelled');
      controller.abort();
    }
  }, HEARTBEAT_INTERVAL_MS);

  const timeoutSeconds = PROFILE_TIMEOUT_SECONDS[dispatchTarget.profile] ?? 300;
  const hardTimeoutMs = (timeoutSeconds + 60) * 1000;
  const timeout = setTimeout(() => {
    log.warn({ hardTimeoutMs }, 'Host controller polling timed out');
    controller.abort();
  }, hardTimeoutMs);

  const jobSpec = {
    runId: input.runId,
    helperId: input.helperId,
    helperVersion: input.helperVersion,
    tenantId: input.tenantId,
    builderTenantId: input.builderTenantId,
    image: dispatchTarget.image,
    pullPolicy: dispatchTarget.pullPolicy,
    profile: dispatchTarget.profile,
    runToken: input.runToken,
    inputs: input.inputs,
    metadata: input.metadata ?? {},
    secrets: dispatchTarget.secrets,
    timeoutSeconds,
    entrypoint: dispatchTarget.entrypoint,
    command: dispatchTarget.command,
    env: dispatchTarget.env,
  };

  try {
    Context.current().heartbeat({ runId: input.runId, stage: 'l2_create_job' });

    const createHeaders: Record<string, string> = {
      'Content-Type': 'application/json',
      'x-temir-internal-token': INTERNAL_TOKEN,
    };

    const createResponse = await withTraceContext(input.traceContext, async () => {
      injectActiveTraceContext(createHeaders);
      return await fetch(`${API_BASE_URL}/v1/internal/host/jobs`, {
        method: 'POST',
        headers: createHeaders,
        body: JSON.stringify({ spec: jobSpec }),
        signal: controller.signal,
      });
    });

    if (!createResponse.ok) {
      const text = await createResponse.text();
      return buildDispatchError('host_controller_error', `Create job failed: ${text}`, {
        status: createResponse.status,
      });
    }

    const created = (await createResponse.json()) as HostControllerCreateJobResponse;
    const { jobId } = created;
    createdJobId = jobId;

    log.info(
      { jobId, profile: dispatchTarget.profile },
      'Created Kubernetes job via Host Controller',
    );

    // Poll until completion.
    while (true) {
      Context.current().heartbeat({ runId: input.runId, stage: 'l2_polling', jobId });

      const statusHeaders: Record<string, string> = {
        'x-temir-internal-token': INTERNAL_TOKEN,
      };

      const statusResponse = await withTraceContext(input.traceContext, async () => {
        injectActiveTraceContext(statusHeaders);
        return await fetch(`${API_BASE_URL}/v1/internal/host/jobs/${jobId}`, {
          method: 'GET',
          headers: statusHeaders,
          signal: controller.signal,
        });
      });

      if (!statusResponse.ok) {
        const text = await statusResponse.text();
        return buildDispatchError('host_controller_error', `Get job status failed: ${text}`, {
          status: statusResponse.status,
        });
      }

      const status = (await statusResponse.json()) as
        | { phase: 'pending' | 'running'; jobId: string; runId: string; startedAt?: string }
        | HostControllerJobCompletionResult;

      if (status.phase === 'pending' || status.phase === 'running') {
        await new Promise((resolve) => setTimeout(resolve, HOST_CONTROLLER_POLL_INTERVAL_MS));
        continue;
      }

      if (status.phase === 'failed') {
        return runWorkflowDispatchResultSchema.parse({
          status: 'failed',
          error: {
            reason: status.error.reason,
            message: status.error.message,
            retryable: status.error.retryable,
            details:
              status.error.exitCode != null ? { exitCode: status.error.exitCode } : undefined,
          } as RunWorkflowError,
          platformCostMinor: status.platformCostMinor,
        });
      }

      const succeeded = status as Extract<
        HostControllerJobCompletionResult,
        { phase: 'succeeded' }
      >;

      const hostId = `k8s-job:${jobId}`;
      const receipt = await registerReceipt({
        runId: input.runId,
        hostId,
        helperId: input.helperId,
        helperVersion: input.helperVersion,
        tenantId: input.tenantId,
        surface: input.surface,
        inputs: input.inputs,
        outputs: succeeded.outputs,
        priceMinor: input.priceMinor,
        currency: input.currency,
        durationMs: succeeded.durationMs,
        jobId,
        profile: dispatchTarget.profile,
        platformCostMinor: succeeded.platformCostMinor,
        traceContext: input.traceContext,
      });

      return runWorkflowDispatchResultSchema.parse({
        status: 'succeeded',
        outputs: succeeded.outputs,
        receiptId: receipt.receiptId,
        hostId,
        durationMs: succeeded.durationMs,
        platformCostMinor: succeeded.platformCostMinor,
        resourceUsage: succeeded.resourceUsage,
      });
    }
  } catch (error) {
    if (controller.signal.aborted) {
      try {
        // Best effort cancel. If the workflow is cancelled, do not leave jobs running.
        if (createdJobId) {
          const deleteHeaders: Record<string, string> = {
            'x-temir-internal-token': INTERNAL_TOKEN,
          };

          await withTraceContext(input.traceContext, async () => {
            injectActiveTraceContext(deleteHeaders);
            await fetch(`${API_BASE_URL}/v1/internal/host/jobs/${createdJobId}`, {
              method: 'DELETE',
              headers: deleteHeaders,
            });
          });
        }
      } catch {
        // ignore
      }
      return buildDispatchError(
        'host_controller_timeout',
        'Host controller call cancelled or timed out',
      );
    }

    const message = error instanceof Error ? error.message : 'Unknown error';
    return buildDispatchError('host_controller_unreachable', message);
  } finally {
    clearInterval(heartbeatInterval);
    clearTimeout(timeout);
  }
}
