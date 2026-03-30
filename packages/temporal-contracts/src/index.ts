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
 * Adapter configuration forwarded from the helper manifest into the workflow.
 *
 * This intentionally uses camelCase keys because the control plane normalizes
 * manifest config before handing it to Temporal.
 */
export const runWorkflowAdapterConfigSchema = z.object({
  type: z.enum([
    'http',
    'streaming',
    'websocket',
    'grpc',
    'async_job',
    'file_exchange',
    'embedded',
    'custom',
  ]),
  endpoint: z.string().url().optional(),
  provider: z.string().min(1).optional(),
  modelId: z.string().min(1).optional(),
  autoConfig: z.boolean().optional(),
  auth: z.record(z.unknown()).optional(),
  inputMapping: z.record(z.string()).optional(),
  outputMapping: z.record(z.string()).optional(),
  timeoutMs: z.number().int().min(1000).max(3600000).optional(),
  retryPolicy: z
    .object({
      maxRetries: z.number().int().min(0).max(5).optional(),
      backoffMs: z.number().int().min(100).max(60000).optional(),
      backoffMultiplier: z.number().min(1).max(5).optional(),
      retryableStatusCodes: z.array(z.number().int()).optional(),
    })
    .optional(),
  pollIntervalMs: z.number().int().min(500).max(60000).optional(),
  callbackUrl: z.string().url().optional(),
  headers: z.record(z.string()).optional(),
});
export type RunWorkflowAdapterConfig = z.infer<typeof runWorkflowAdapterConfigSchema>;

const interactionInputSchema = z.discriminatedUnion('type', [
  z.object({
    type: z.literal('string'),
    name: z.string().min(1),
    label: z.string().optional(),
    description: z.string().optional(),
    required: z.boolean().optional(),
    default: z.string().optional(),
  }),
  z.object({
    type: z.literal('enum'),
    name: z.string().min(1),
    label: z.string().optional(),
    description: z.string().optional(),
    required: z.boolean().optional(),
    options: z
      .array(
        z.object({
          value: z.string().min(1),
          label: z.string().optional(),
        }),
      )
      .min(1),
    multi: z.boolean().optional(),
    dynamic: z.boolean().optional(),
    default: z.union([z.string().min(1), z.array(z.string().min(1))]).optional(),
  }),
  z.object({
    type: z.literal('boolean'),
    name: z.string().min(1),
    label: z.string().optional(),
    description: z.string().optional(),
    default: z.boolean().optional(),
  }),
  z.object({
    type: z.literal('json'),
    name: z.string().min(1),
    label: z.string().optional(),
    description: z.string().optional(),
    required: z.boolean().optional(),
    schema_ref: z.string().url().optional(),
  }),
  z.object({
    type: z.literal('file'),
    name: z.string().min(1),
    label: z.string().optional(),
    description: z.string().optional(),
    accept: z.array(z.string()).min(1),
    max_size_mb: z.number().int().min(1).max(512).optional(),
  }),
]);

export const runWorkflowInteractionPointSchema = z.object({
  name: z.string().min(1),
  label: z.string().optional(),
  description: z.string().optional(),
  trigger: z.enum(['always', 'conditional', 'on_ambiguity', 'on_error', 'on_threshold']).default('always'),
  condition_expr: z.string().optional(),
  inputs: z.array(interactionInputSchema).min(1),
  timeout_seconds: z.number().int().min(5).max(86400).default(300),
  timeout_action: z.enum(['use_defaults', 'skip', 'fail', 'auto_approve']).default('fail'),
  responder: z.enum(['human', 'agent', 'any']).default('any'),
  priority: z.enum(['low', 'normal', 'high', 'critical']).default('normal'),
  requires_approval: z.boolean().default(false),
});
export type RunWorkflowInteractionPoint = z.infer<typeof runWorkflowInteractionPointSchema>;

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
  /** Normalized model adapter configuration from the helper manifest. */
  adapterConfig: runWorkflowAdapterConfigSchema.optional(),
  /** Declared interaction points from the helper manifest. */
  interactions: z.array(runWorkflowInteractionPointSchema).optional(),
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

// ─────────────────────────────────────────────────────────────────────────────
// Layer 1: Interaction Signals
// ─────────────────────────────────────────────────────────────────────────────

/** Signal sent by surfaces/agents to respond to an interaction request. */
export const INTERACTION_RESPONSE_SIGNAL = 'interactionResponse';

/** Signal emitted by the workflow when it requests interaction. */
export const INTERACTION_REQUESTED_QUERY = 'activeInteraction';

/**
 * Payload for an interaction request emitted by the workflow.
 */
export const interactionRequestPayloadSchema = z.object({
  interactionId: z.string().min(1),
  interactionName: z.string().min(1),
  prompt: z.string(),
  context: z.record(z.unknown()).optional(),
  dynamicOptions: z.record(z.array(z.object({
    value: z.string().min(1),
    label: z.string().optional(),
    description: z.string().optional(),
  }))).optional(),
  inputs: z.array(z.record(z.unknown())),
  deadline: z.string().datetime({ offset: true }),
  responder: z.enum(['human', 'agent', 'any']),
  priority: z.enum(['low', 'normal', 'high', 'critical']),
  requiresApproval: z.boolean(),
  sequence: z.number().int().min(1),
});

export type InteractionRequestPayload = z.infer<typeof interactionRequestPayloadSchema>;

/**
 * Payload for an interaction response signal.
 */
export const interactionResponsePayloadSchema = z.object({
  interactionId: z.string().min(1),
  action: z.enum(['respond', 'skip', 'abort']),
  data: z.record(z.unknown()).optional(),
  responderType: z.enum(['human', 'agent']),
  responderId: z.string().min(1),
  message: z.string().optional(),
});

export type InteractionResponsePayload = z.infer<typeof interactionResponsePayloadSchema>;

// ─────────────────────────────────────────────────────────────────────────────
// Layer 2: Agent-to-Agent Support
// ─────────────────────────────────────────────────────────────────────────────

/**
 * Extended workflow input with agent evolution fields.
 */
export const agentRunWorkflowInputSchema = runWorkflowInputSchema.extend({
  /** Parent run ID (for sub-agent runs). */
  parentRunId: z.string().min(1).optional(),

  /** Run group ID (shared across the execution tree). */
  runGroupId: z.string().min(1).optional(),

  /** Depth in the delegation tree (0 = root). */
  runDepth: z.number().int().min(0).default(0),

  /** Maximum delegation depth allowed. */
  maxDelegationDepth: z.number().int().min(0).max(10).default(3),

  /** Remaining budget for this run and its sub-agents. */
  remainingBudgetMinor: z.number().int().min(0).optional(),

  /** Memory context assembled for this run. */
  memoryContext: z.record(z.unknown()).optional(),

  /** Whether interaction points are enabled for this run. */
  interactionsEnabled: z.boolean().default(true),
});

export type AgentRunWorkflowInput = z.infer<typeof agentRunWorkflowInputSchema>;

/**
 * Extended workflow result with agent evolution fields.
 */
export const agentRunWorkflowResultSchema = runWorkflowResultSchema.extend({
  /** Child run IDs spawned during this run. */
  childRunIds: z.array(z.string()).optional(),

  /** Run group ID. */
  runGroupId: z.string().optional(),

  /** Total interactions that occurred. */
  interactionCount: z.number().int().min(0).optional(),

  /** Memory entries written during this run. */
  memoriesWritten: z.number().int().min(0).optional(),

  /** Total cost including sub-agent costs. */
  totalCostMinor: z.number().int().min(0).optional(),

  /** Receipt chain (parent + child receipt IDs). */
  receiptChain: z.array(z.object({
    runId: z.string(),
    receiptId: z.string().optional(),
    helperId: z.string(),
    costMinor: z.number().int().min(0).optional(),
  })).optional(),
});

export type AgentRunWorkflowResult = z.infer<typeof agentRunWorkflowResultSchema>;

/**
 * Signal to request a sub-agent invocation from the orchestrator.
 * The workflow validates the request against delegation policy and budget,
 * then spawns a child workflow.
 */
export const SUB_AGENT_REQUEST_SIGNAL = 'subAgentRequest';
export const SUB_AGENT_RESULT_SIGNAL = 'subAgentResult';

export const subAgentRequestSignalSchema = z.object({
  requestId: z.string().min(1),
  targetHelperId: z.string().min(1),
  targetVersion: z.string().optional(),
  inputs: z.record(z.unknown()),
  budgetCeilingMinor: z.number().int().min(0),
  timeoutMs: z.number().int().min(1000).default(60000),
  instructions: z.string().optional(),
  awaitResult: z.boolean().default(true),
});

export type SubAgentRequestSignal = z.infer<typeof subAgentRequestSignalSchema>;

// ─────────────────────────────────────────────────────────────────────────────
// Layer 3: Memory Signals
// ─────────────────────────────────────────────────────────────────────────────

/** Signal for the workflow to write memory entries. */
export const MEMORY_WRITE_SIGNAL = 'memoryWrite';

export const memoryWriteSignalSchema = z.object({
  namespace: z.string().min(1),
  key: z.string().min(1),
  value: z.unknown(),
  scope: z.enum(['global', 'tenant', 'user', 'session']),
  scopeId: z.string().min(1),
  ttlSeconds: z.number().int().min(0).optional(),
});

export type MemoryWriteSignal = z.infer<typeof memoryWriteSignalSchema>;
