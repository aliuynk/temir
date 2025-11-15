import { z } from 'zod';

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
  }),
  z.object({
    status: z.literal('failed'),
    error: runWorkflowErrorSchema,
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
