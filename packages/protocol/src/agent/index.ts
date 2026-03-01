import { z } from 'zod';
import {
  CurrencyCodeSchema,
  IsoDateTimeSchema,
  MinorCurrencySchema,
  NonEmptyStringSchema,
  UrlSchema,
} from '../manifest';

// ─────────────────────────────────────────────────────────────────────────────
// Interaction Events (Layer 1)
// ─────────────────────────────────────────────────────────────────────────────

/**
 * An interaction request emitted by a running helper.
 * The workflow pauses and waits for a response signal.
 */
export const InteractionRequestSchema = z.object({
  /** Unique ID for this interaction instance. */
  interaction_id: NonEmptyStringSchema,

  /** Run that emitted this interaction. */
  run_id: NonEmptyStringSchema,

  /** Interaction point name (matches manifest declaration). */
  interaction_name: NonEmptyStringSchema,

  /** Human-readable prompt/question. */
  prompt: z.string().max(10000),

  /** Structured context for the interaction (e.g., partial results). */
  context: z.record(z.unknown()).optional(),

  /**
   * Dynamic options for enum inputs (populated at runtime).
   * Keyed by input name → array of options.
   */
  dynamic_options: z
    .record(
      z.array(
        z.object({
          value: NonEmptyStringSchema,
          label: z.string().optional(),
          description: z.string().optional(),
        }),
      ),
    )
    .optional(),

  /** Deadline for response (ISO 8601). */
  deadline: IsoDateTimeSchema,

  /** Who can respond. */
  responder: z.enum(['human', 'agent', 'any']),

  /** Priority for UI rendering. */
  priority: z.enum(['low', 'normal', 'high', 'critical']),

  /** Whether this requires approval-level trust. */
  requires_approval: z.boolean(),

  /** Sequence number within the run (1-indexed). */
  sequence: z.number().int().min(1),

  /** Timestamp when emitted. */
  created_at: IsoDateTimeSchema,
});

export type InteractionRequest = z.infer<typeof InteractionRequestSchema>;

/**
 * A response to an interaction request.
 * Sent as a Temporal signal to resume the workflow.
 */
export const InteractionResponseSchema = z.object({
  /** ID of the interaction being responded to. */
  interaction_id: NonEmptyStringSchema,

  /** Run that emitted the interaction. */
  run_id: NonEmptyStringSchema,

  /** The response action. */
  action: z.enum(['respond', 'skip', 'abort']),

  /** Key-value response data (validated against interaction inputs schema). */
  data: z.record(z.unknown()).optional(),

  /** Who responded. */
  responder_type: z.enum(['human', 'agent']),

  /** Actor ID (user or agent run_id). */
  responder_id: NonEmptyStringSchema,

  /** Optional message/reasoning from the responder. */
  message: z.string().max(5000).optional(),

  /** Timestamp of response. */
  responded_at: IsoDateTimeSchema,
});

export type InteractionResponse = z.infer<typeof InteractionResponseSchema>;

// ─────────────────────────────────────────────────────────────────────────────
// Agent-to-Agent Protocol (Layer 2)
// ─────────────────────────────────────────────────────────────────────────────

/**
 * A sub-agent invocation request.
 * A running agent creates this to delegate work to another helper.
 */
export const SubAgentRequestSchema = z.object({
  /** Parent run ID. */
  parent_run_id: NonEmptyStringSchema,

  /** Run group ID (shared across all runs in the same execution tree). */
  run_group_id: NonEmptyStringSchema,

  /** Depth in the delegation tree (1 = direct child of the root run). */
  depth: z.number().int().min(1),

  /** Target helper to invoke. */
  target_helper_id: NonEmptyStringSchema,

  /** Target helper version (optional, defaults to latest published). */
  target_version: z.string().optional(),

  /** Inputs for the sub-agent run. */
  inputs: z.record(z.unknown()),

  /** Budget ceiling for this sub-agent run (minor units). */
  budget_ceiling_minor: MinorCurrencySchema,

  /** Currency. */
  currency: CurrencyCodeSchema.default('USD'),

  /** Timeout for the sub-agent run in milliseconds. */
  timeout_ms: z.number().int().min(1000).max(3600000).default(60000),

  /** Optional context/instructions for the sub-agent. */
  instructions: z.string().max(10000).optional(),

  /**
   * Whether to wait for the sub-agent to complete (synchronous)
   * or fire-and-forget (asynchronous).
   */
  await_result: z.boolean().default(true),

  /** Metadata propagated to the sub-agent run. */
  metadata: z.record(z.unknown()).optional(),

  /** Trace context for distributed tracing. */
  trace_context: z.record(z.string()).optional(),
});

export type SubAgentRequest = z.infer<typeof SubAgentRequestSchema>;

/**
 * Result of a sub-agent invocation.
 */
export const SubAgentResultSchema = z.discriminatedUnion('status', [
  z.object({
    status: z.literal('succeeded'),
    run_id: NonEmptyStringSchema,
    outputs: z.record(z.unknown()),
    receipt_id: NonEmptyStringSchema.optional(),
    duration_ms: z.number().int().min(0),
    cost_minor: MinorCurrencySchema,
  }),
  z.object({
    status: z.literal('failed'),
    run_id: NonEmptyStringSchema.optional(),
    error: z.object({
      reason: NonEmptyStringSchema,
      message: z.string(),
      retryable: z.boolean().optional(),
    }),
    cost_minor: MinorCurrencySchema.optional(),
  }),
  z.object({
    status: z.literal('timeout'),
    run_id: NonEmptyStringSchema.optional(),
    partial_outputs: z.record(z.unknown()).optional(),
  }),
  z.object({
    status: z.literal('budget_exceeded'),
    run_id: NonEmptyStringSchema.optional(),
    requested_minor: MinorCurrencySchema,
    available_minor: MinorCurrencySchema,
  }),
]);

export type SubAgentResult = z.infer<typeof SubAgentResultSchema>;

/**
 * Agent negotiation message.
 * Used when agents support the 'negotiation' protocol to reach agreement
 * on parameters, scope, or pricing before committing to a sub-run.
 */
export const AgentNegotiationSchema = z.object({
  /** Unique negotiation session ID. */
  negotiation_id: NonEmptyStringSchema,

  /** Parent run initiating negotiation. */
  parent_run_id: NonEmptyStringSchema,

  /** Target helper being negotiated with. */
  target_helper_id: NonEmptyStringSchema,

  /** Current negotiation phase. */
  phase: z.enum(['propose', 'counter', 'accept', 'reject', 'timeout']),

  /** Proposed terms. */
  terms: z.object({
    inputs: z.record(z.unknown()).optional(),
    budget_ceiling_minor: MinorCurrencySchema.optional(),
    timeout_ms: z.number().int().optional(),
    quality_requirements: z.string().optional(),
  }),

  /** Message/reasoning. */
  message: z.string().max(5000).optional(),

  /** Round number (increments with each exchange). */
  round: z.number().int().min(1),

  /** Maximum rounds before auto-timeout. */
  max_rounds: z.number().int().min(1).max(10).default(3),

  /** Timestamp. */
  created_at: IsoDateTimeSchema,
});

export type AgentNegotiation = z.infer<typeof AgentNegotiationSchema>;

/**
 * Receipt chain entry for linking parent and child receipts.
 */
export const ReceiptChainEntrySchema = z.object({
  /** Run ID of this node in the chain. */
  run_id: NonEmptyStringSchema,

  /** Helper that produced this receipt. */
  helper_id: NonEmptyStringSchema,

  /** Receipt ID (available after run completes). */
  receipt_id: NonEmptyStringSchema.optional(),

  /** Parent run ID (null for root). */
  parent_run_id: z.string().nullable(),

  /** Depth in the tree. */
  depth: z.number().int().min(0),

  /** Status. */
  status: z.enum(['pending', 'running', 'succeeded', 'failed', 'cancelled']),

  /** Cost in minor units. */
  cost_minor: MinorCurrencySchema.optional(),

  /** Duration in ms. */
  duration_ms: z.number().int().min(0).optional(),
});

export type ReceiptChainEntry = z.infer<typeof ReceiptChainEntrySchema>;

/**
 * Complete receipt chain for an execution tree.
 */
export const ReceiptChainSchema = z.object({
  /** Run group ID. */
  run_group_id: NonEmptyStringSchema,

  /** Root run ID. */
  root_run_id: NonEmptyStringSchema,

  /** All runs in the tree. */
  entries: z.array(ReceiptChainEntrySchema).min(1),

  /** Total cost across all runs. */
  total_cost_minor: MinorCurrencySchema,

  /** Total duration of the root run. */
  total_duration_ms: z.number().int().min(0),

  /** Aggregated status. */
  status: z.enum(['running', 'succeeded', 'partially_failed', 'failed']),
});

export type ReceiptChain = z.infer<typeof ReceiptChainSchema>;

// ─────────────────────────────────────────────────────────────────────────────
// Memory Protocol (Layer 3)
// ─────────────────────────────────────────────────────────────────────────────

/**
 * A memory entry stored by a helper.
 */
export const MemoryEntrySchema = z.object({
  /** Auto-generated entry ID. */
  entry_id: NonEmptyStringSchema,

  /** Helper that owns this memory. */
  helper_id: NonEmptyStringSchema,

  /** Memory namespace (declared in manifest). */
  namespace: NonEmptyStringSchema,

  /** Scope discriminator. */
  scope: z.enum(['global', 'tenant', 'user', 'session']),

  /** Scope value (tenant_id, user_id, session_id, or 'global'). */
  scope_id: NonEmptyStringSchema,

  /** The memory key (for lookup/upsert). */
  key: NonEmptyStringSchema,

  /** The memory value. */
  value: z.unknown(),

  /** Embedding vector for semantic retrieval (optional). */
  embedding: z.array(z.number()).optional(),

  /** Source run that produced this memory. */
  source_run_id: NonEmptyStringSchema.optional(),

  /** Confidence score (0-1) for adaptive memories. */
  confidence: z.number().min(0).max(1).optional(),

  /** Creation timestamp. */
  created_at: IsoDateTimeSchema,

  /** Last update timestamp. */
  updated_at: IsoDateTimeSchema,

  /** Expiry timestamp (null = no expiry). */
  expires_at: IsoDateTimeSchema.nullable().optional(),
});

export type MemoryEntry = z.infer<typeof MemoryEntrySchema>;

/**
 * Memory query for retrieving relevant context before a run.
 */
export const MemoryQuerySchema = z.object({
  /** Helper ID. */
  helper_id: NonEmptyStringSchema,

  /** Namespace to query. */
  namespace: NonEmptyStringSchema,

  /** Scope filter. */
  scope: z.enum(['global', 'tenant', 'user', 'session']),
  scope_id: NonEmptyStringSchema,

  /** Optional key prefix for filtering. */
  key_prefix: z.string().optional(),

  /** Optional semantic query for embedding-based retrieval. */
  semantic_query: z.string().optional(),

  /** Maximum entries to return. */
  limit: z.number().int().min(1).max(100).default(20),

  /** Maximum token budget for returned context. */
  max_tokens: z.number().int().min(0).optional(),
});

export type MemoryQuery = z.infer<typeof MemoryQuerySchema>;

/**
 * Feedback submitted after a run completes.
 */
export const RunFeedbackSchema = z.object({
  /** Auto-generated feedback ID. */
  feedback_id: NonEmptyStringSchema,

  /** Run that this feedback applies to. */
  run_id: NonEmptyStringSchema,

  /** Helper ID. */
  helper_id: NonEmptyStringSchema,

  /** Tenant ID. */
  tenant_id: NonEmptyStringSchema,

  /** Actor who submitted feedback. */
  actor_id: NonEmptyStringSchema,

  /** Feedback type. */
  type: z.enum(['rating', 'thumbs', 'text', 'correction']),

  /** Rating value (1-5, for type=rating). */
  rating: z.number().int().min(1).max(5).optional(),

  /** Thumbs value (for type=thumbs). */
  thumbs: z.enum(['up', 'down']).optional(),

  /** Text feedback. */
  text: z.string().max(5000).optional(),

  /**
   * Correction data (for type=correction).
   * Maps output field names to corrected values.
   */
  corrections: z.record(z.unknown()).optional(),

  /** Timestamp. */
  created_at: IsoDateTimeSchema,
});

export type RunFeedback = z.infer<typeof RunFeedbackSchema>;

/**
 * Context injection payload — memory and history assembled for a run.
 */
export const RunContextSchema = z.object({
  /** Run ID this context was assembled for. */
  run_id: NonEmptyStringSchema,

  /** Helper ID. */
  helper_id: NonEmptyStringSchema,

  /** Memory entries retrieved for this run. */
  memories: z.array(MemoryEntrySchema).default([]),

  /** Recent run summaries for context. */
  run_history: z
    .array(
      z.object({
        run_id: NonEmptyStringSchema,
        status: z.string(),
        inputs_summary: z.string().optional(),
        outputs_summary: z.string().optional(),
        feedback: z.string().optional(),
        created_at: IsoDateTimeSchema,
      }),
    )
    .default([]),

  /** Total tokens consumed by this context. */
  total_tokens: z.number().int().min(0),

  /** Timestamp when context was assembled. */
  assembled_at: IsoDateTimeSchema,
});

export type RunContext = z.infer<typeof RunContextSchema>;
