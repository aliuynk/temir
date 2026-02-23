import { z } from 'zod';

/**
 * Execution level determines how the helper runs.
 */
export const executionLevelSchema = z.enum(['L1', 'L2', 'L3']);
export type ExecutionLevel = z.infer<typeof executionLevelSchema>;

/**
 * Host profile for resource allocation.
 */
export const hostProfileSchema = z.enum([
  'container_small',
  'container_medium',
  'container_large',
  'job_medium',
  'job_large',
  'gpu_small',
]);
export type HostProfile = z.infer<typeof hostProfileSchema>;

/**
 * Dispatch target for routing runs to different execution modes.
 */
export const dispatchTargetSchema = z.discriminatedUnion('type', [
  z.object({
    type: z.literal('external_webhook'),
    url: z.string().url(),
    hmacSecret: z.string().optional(),
    timeoutMs: z.number().int().min(1000).default(30000),
    headers: z.record(z.string()).optional(),
  }),
  z.object({
    type: z.literal('native_container'),
    image: z.string().min(1),
    profile: hostProfileSchema,
    pullPolicy: z.enum(['Always', 'IfNotPresent', 'Never']).default('IfNotPresent'),
    entrypoint: z.array(z.string()).optional(),
    command: z.array(z.string()).optional(),
    env: z.record(z.string()).optional(),
    secrets: z.array(z.string()).optional(),
  }),
  z.object({
    type: z.literal('byoh'),
    hostId: z.string().min(1),
    endpoint: z.string().url(),
    publicKey: z.string().optional(),
  }),
]);
export type DispatchTarget = z.infer<typeof dispatchTargetSchema>;

/**
 * Workflow input for run orchestration.
 */
export const runWorkflowInputSchema = z.object({
  runId: z.string().min(1),
  installId: z.string().min(1),
  helperId: z.string().min(1),
  helperVersion: z.string().min(1),
  tenantId: z.string().min(1),
  surface: z.string().min(1),
  priceMinor: z.number().int().min(0),
  currency: z.string().min(1),
  source: z.string().min(1),
  inputs: z.record(z.any()),
  metadata: z.record(z.any()).optional(),
  runToken: z.string().min(10),
  /**
   * W3C trace context carrier captured at workflow start (e.g. `traceparent`, `tracestate`).
   *
   * This enables correlation across API → Temporal → dispatch targets even though Temporal is an async boundary.
   */
  traceContext: z.record(z.string()).optional(),
  /**
   * Gate custom Temir* Search Attribute upserts.
   * Keep disabled unless the Temporal namespace has the attributes registered.
   */
  enableSearchAttributes: z.boolean().optional(),

  // New fields for multi-level execution
  /** Execution level (L1, L2, L3) */
  executionLevel: executionLevelSchema.default('L1'),
  /** Builder tenant ID (for hosting credits) */
  builderTenantId: z.string().min(1).optional(),
  /** Dispatch target (resolved by control plane) */
  dispatchTarget: dispatchTargetSchema.optional(),
  /** Estimated platform cost in minor units */
  estimatedCostMinor: z.number().int().min(0).optional(),
});

export type RunWorkflowInput = z.infer<typeof runWorkflowInputSchema>;

export const runWorkflowErrorSchema = z.object({
  reason: z.string().min(1),
  message: z.string().min(1),
  retryable: z.boolean().optional(),
  details: z.record(z.any()).optional(),
});

export type RunWorkflowError = z.infer<typeof runWorkflowErrorSchema>;

export const runWorkflowDispatchResultSchema = z.union([
  z.object({
    status: z.literal('succeeded'),
    outputs: z.record(z.any()).default({}),
    receiptId: z.string().optional(),
    receiptUrl: z.string().url().optional(),
    hostId: z.string().optional(),
    // New fields for L2/L3 execution
    /** Actual execution duration in milliseconds */
    durationMs: z.number().int().min(0).optional(),
    /** Actual platform cost in minor units */
    platformCostMinor: z.number().int().min(0).optional(),
    /** Resource usage metrics */
    resourceUsage: z
      .object({
        cpuSecondsUsed: z.number().min(0),
        memoryMbSecondsUsed: z.number().min(0),
        gpuSecondsUsed: z.number().min(0).optional(),
      })
      .optional(),
  }),
  z.object({
    status: z.literal('failed'),
    error: runWorkflowErrorSchema,
    /** Actual platform cost incurred before failure */
    platformCostMinor: z.number().int().min(0).optional(),
  }),
]);

export type RunWorkflowDispatchResult = z.infer<typeof runWorkflowDispatchResultSchema>;

export const runWorkflowResultSchema = z.object({
  runId: z.string().min(1),
  status: z.enum(['succeeded', 'failed']),
  outputs: z.record(z.any()).optional(),
  receiptId: z.string().optional(),
  receiptUrl: z.string().url().optional(),
  error: runWorkflowErrorSchema.optional(),
});

export type RunWorkflowResult = z.infer<typeof runWorkflowResultSchema>;

export const runStatusTransitionSchema = z.object({
  runId: z.string().min(1),
  status: z.enum(['running', 'succeeded', 'failed', 'cancelled', 'refunded']),
  error: runWorkflowErrorSchema.optional(),
});

export type RunStatusTransition = z.infer<typeof runStatusTransitionSchema>;

export const RUN_WORKFLOW_TYPE = 'runOrchestratorWorkflow';
export const RUNS_TASK_QUEUE = 'runs.default';

/**
 * Signal names are part of the control-plane ↔ worker contract.
 * Keep them versioned and centralized here to prevent drift.
 */
export const CANCEL_RUN_SIGNAL = 'cancelRun';
