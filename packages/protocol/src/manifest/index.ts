import { z } from 'zod';

/**
 * Shared primitives
 */
export const NonEmptyStringSchema = z.string().min(1).trim();
export const SlugSchema = z
  .string()
  .regex(/^[a-z0-9][a-z0-9-]{1,62}[a-z0-9]$/i, 'must be 2-64 chars (letters, numbers, hyphen)');
export const IsoDateTimeSchema = z.string().datetime({ offset: true });
export const CurrencyCodeSchema = z.string().regex(/^[A-Z]{3}$/, 'must be 3-letter ISO code');
export const MinorCurrencySchema = z.number().int().min(0);
export const PercentageSchema = z.number().min(0).max(100);

export const MoneyValueSchema = z.object({
  amount_minor: MinorCurrencySchema,
  currency: CurrencyCodeSchema.default('USD'),
});

export const UrlSchema = z.string().url();

/**
 * Helper Manifest Contract
 */
const ManifestInputBaseSchema = z.object({
  name: SlugSchema,
  label: NonEmptyStringSchema.optional(),
  description: z.string().optional(),
  required: z.boolean().default(true),
  ui: z
    .object({
      placeholder: z.string().optional(),
      helper_text: z.string().optional(),
    })
    .optional(),
});

const ManifestStringInputSchema = ManifestInputBaseSchema.extend({
  type: z.literal('string'),
  multiline: z.boolean().default(false),
  min_length: z.number().int().min(0).optional(),
  max_length: z.number().int().positive().optional(),
  pattern: z
    .object({
      regex: z.string(),
      message: z.string().optional(),
    })
    .optional(),
  default: z.string().optional(),
});

const ManifestEnumInputSchema = ManifestInputBaseSchema.extend({
  type: z.literal('enum'),
  options: z.array(z.object({ value: NonEmptyStringSchema, label: z.string().optional() })).min(1),
  default: NonEmptyStringSchema.optional(),
});

const ManifestNumberInputSchema = ManifestInputBaseSchema.extend({
  type: z.literal('number'),
  min: z.number().optional(),
  max: z.number().optional(),
  step: z.number().positive().optional(),
  default: z.number().optional(),
});

const ManifestBooleanInputSchema = ManifestInputBaseSchema.extend({
  type: z.literal('boolean'),
  default: z.boolean().optional(),
});

const ManifestFileInputSchema = ManifestInputBaseSchema.extend({
  type: z.literal('file'),
  accept: z.array(z.string()).min(1),
  max_size_mb: z.number().int().min(1).max(512).default(25),
});

const ManifestJsonInputSchema = ManifestInputBaseSchema.extend({
  type: z.literal('json'),
  schema_ref: UrlSchema.optional(),
});

export const ManifestInputSchema = z.discriminatedUnion('type', [
  ManifestStringInputSchema,
  ManifestEnumInputSchema,
  ManifestNumberInputSchema,
  ManifestBooleanInputSchema,
  ManifestFileInputSchema,
  ManifestJsonInputSchema,
]);

const ManifestOutputBaseSchema = z.object({
  name: SlugSchema,
  label: z.string().optional(),
  description: z.string().optional(),
});

const ManifestOutputStringSchema = ManifestOutputBaseSchema.extend({
  type: z.literal('string'),
});

const ManifestOutputNumberSchema = ManifestOutputBaseSchema.extend({
  type: z.literal('number'),
});

const ManifestOutputBooleanSchema = ManifestOutputBaseSchema.extend({
  type: z.literal('boolean'),
});

const ManifestOutputFileSchema = ManifestOutputBaseSchema.extend({
  type: z.literal('file'),
  mime_type: z.string().optional(),
});

const ManifestOutputJsonSchema = ManifestOutputBaseSchema.extend({
  type: z.literal('json'),
  schema_ref: UrlSchema.optional(),
});

export const ManifestOutputSchema = z.discriminatedUnion('type', [
  ManifestOutputStringSchema,
  ManifestOutputNumberSchema,
  ManifestOutputBooleanSchema,
  ManifestOutputFileSchema,
  ManifestOutputJsonSchema,
]);

const SlackPermissionSchema = z.object({
  scopes: z.array(NonEmptyStringSchema).min(1),
  bot_user: z.string().optional(),
});

const NotionPermissionSchema = z.object({
  capabilities: z.array(NonEmptyStringSchema).min(1),
});

const NetworkPermissionSchema = z.object({
  allow_domains: z.array(NonEmptyStringSchema).min(1),
  deny_domains: z.array(NonEmptyStringSchema).optional(),
});

const ConnectorPermissionSchema = z.object({
  name: NonEmptyStringSchema,
  scopes: z.array(NonEmptyStringSchema).default([]),
  doc_url: UrlSchema.optional(),
});

const SecretRequirementSchema = z.object({
  name: z.string(),
  description: z.string().optional(),
  optional: z.boolean().default(false),
});

export const ManifestPermissionsSchema = z
  .object({
    slack: SlackPermissionSchema.optional(),
    notion: NotionPermissionSchema.optional(),
    network: NetworkPermissionSchema.optional(),
    connectors: z.array(ConnectorPermissionSchema).optional(),
    secrets: z.array(SecretRequirementSchema).optional(),
  })
  .refine(
    (val) =>
      Boolean(
        val.slack ||
          val.notion ||
          val.network ||
          (val.connectors && val.connectors.length) ||
          (val.secrets && val.secrets.length),
      ),
    { message: 'At least one permission block must be present' },
  );

const PerRunPricingSchema = z.object({
  model: z.literal('per_run'),
  amount_minor: MinorCurrencySchema.min(1),
  currency: CurrencyCodeSchema.default('USD'),
  platform_take_pct: PercentageSchema.default(20),
});

const CreditBucketPricingSchema = z.object({
  model: z.literal('credit_bucket'),
  package_minor: MinorCurrencySchema.min(1),
  credits: z.number().int().min(1),
  overage_minor: MinorCurrencySchema.optional(),
  currency: CurrencyCodeSchema.default('USD'),
});

const HybridPricingSchema = z.object({
  model: z.literal('hybrid'),
  base_minor: MinorCurrencySchema.min(0),
  per_run_minor: MinorCurrencySchema.min(1),
  currency: CurrencyCodeSchema.default('USD'),
});

export const ManifestPricingSchema = z.discriminatedUnion('model', [
  PerRunPricingSchema,
  CreditBucketPricingSchema,
  HybridPricingSchema,
]);

export const ManifestResaleSchema = z.object({
  allowed: z.boolean().default(true),
  min_price_minor: MinorCurrencySchema.optional(),
  currency: CurrencyCodeSchema.default('USD'),
  policy_url: UrlSchema.optional(),
});

export const ManifestDependencySchema = z.object({
  artifact: NonEmptyStringSchema,
  version: z.string(),
  split_pct: PercentageSchema,
  required: z.boolean().default(true),
});

/**
 * Host execution profiles define resource allocation for container execution.
 * Each profile maps to specific CPU, memory, timeout, and cost configurations.
 */
export const HostProfileSchema = z.enum([
  'container_small', // 0.25 CPU, 256Mi, 60s timeout
  'container_medium', // 1.0 CPU, 1Gi, 300s timeout
  'container_large', // 4.0 CPU, 8Gi, 600s timeout
  'job_medium', // 2.0 CPU, 4Gi, 1800s timeout (long-running)
  'job_large', // 4.0 CPU, 16Gi, 3600s timeout (batch processing)
  'gpu_small', // 2.0 CPU, 8Gi, 1 GPU, 600s timeout
]);

export type HostProfile = z.infer<typeof HostProfileSchema>;

/**
 * Resource configuration for each host profile.
 */
export const ResourceConfigSchema = z.object({
  cpu: z.string(),
  memory: z.string(),
  timeoutSeconds: z.number().int().min(1),
  costPerSecondMinor: z.number().min(0),
  gpu: z.number().int().min(0).optional(),
});

export type ResourceConfig = z.infer<typeof ResourceConfigSchema>;

/**
 * Resource profile configurations (authoritative defaults).
 */
export const RESOURCE_PROFILES: Record<HostProfile, ResourceConfig> = {
  container_small: {
    cpu: '250m',
    memory: '256Mi',
    timeoutSeconds: 60,
    costPerSecondMinor: 0.001,
  },
  container_medium: {
    cpu: '1000m',
    memory: '1Gi',
    timeoutSeconds: 300,
    costPerSecondMinor: 0.005,
  },
  container_large: {
    cpu: '4000m',
    memory: '8Gi',
    timeoutSeconds: 600,
    costPerSecondMinor: 0.02,
  },
  job_medium: {
    cpu: '2000m',
    memory: '4Gi',
    timeoutSeconds: 1800,
    costPerSecondMinor: 0.01,
  },
  job_large: {
    cpu: '4000m',
    memory: '16Gi',
    timeoutSeconds: 3600,
    costPerSecondMinor: 0.03,
  },
  gpu_small: {
    cpu: '2000m',
    memory: '8Gi',
    timeoutSeconds: 600,
    costPerSecondMinor: 0.1,
    gpu: 1,
  },
};

/**
 * Execution level determines how the helper runs:
 * - L1: External webhook (n8n, OpenAI, etc.) - delegated execution
 * - L2: Native container - platform-managed K8s execution
 * - L3: Trusted container - attestation-verified execution
 */
export const ExecutionLevelSchema = z.enum(['L1', 'L2', 'L3']);
export type ExecutionLevel = z.infer<typeof ExecutionLevelSchema>;

/**
 * Container configuration for L2/L3 helpers.
 * Specifies the container image and runtime settings.
 */
export const ContainerConfigSchema = z.object({
  /** Container image URL (e.g., ghcr.io/org/helper:v1.0.0) */
  image: z.string().min(1),
  /** Image pull policy */
  pull_policy: z.enum(['Always', 'IfNotPresent', 'Never']).default('IfNotPresent'),
  /** Entry point override (optional) */
  entrypoint: z.array(z.string()).optional(),
  /** Command override (optional) */
  command: z.array(z.string()).optional(),
  /** Working directory inside container */
  working_dir: z.string().optional(),
  /** Environment variables to inject */
  env: z.record(z.string()).optional(),
  /** Secret names to inject from Vault */
  secrets: z.array(NonEmptyStringSchema).optional(),
});

export type ContainerConfig = z.infer<typeof ContainerConfigSchema>;

/**
 * Webhook configuration for L1 helpers.
 * Specifies the external webhook endpoint.
 */
export const WebhookConfigSchema = z.object({
  /** Webhook URL to invoke */
  url: z.string().url(),
  /** HMAC secret for request signing */
  hmac_secret_ref: NonEmptyStringSchema.optional(),
  /** Request timeout in milliseconds */
  timeout_ms: z.number().int().min(1000).max(300000).default(30000),
  /** Custom headers to include */
  headers: z.record(z.string()).optional(),
});

export type WebhookConfig = z.infer<typeof WebhookConfigSchema>;

/**
 * Dispatch target for routing runs to different execution modes.
 */
export const DispatchTargetSchema = z.discriminatedUnion('type', [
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
    profile: HostProfileSchema,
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

export type DispatchTarget = z.infer<typeof DispatchTargetSchema>;

/**
 * Host job status for platform-managed execution.
 */
const HostJobActiveStatusSchema = z.object({
  phase: z.enum(['pending', 'running']),
  jobId: NonEmptyStringSchema,
  runId: NonEmptyStringSchema,
  startedAt: IsoDateTimeSchema.optional(),
});

const HostJobErrorDetailSchema = z.object({
  reason: NonEmptyStringSchema,
  message: z.string(),
  exitCode: z.number().int().optional(),
  retryable: z.boolean(),
});

const HostJobResourceUsageSchema = z.object({
  cpuSecondsUsed: z.number().min(0),
  memoryMbSecondsUsed: z.number().min(0),
  gpuSecondsUsed: z.number().min(0).optional(),
  storageBytesRead: z.number().min(0).optional(),
  storageBytesWritten: z.number().min(0).optional(),
  networkBytesSent: z.number().min(0).optional(),
  networkBytesReceived: z.number().min(0).optional(),
});

const HostJobCompletionStatusSchema = z.object({
  runId: NonEmptyStringSchema,
  phase: z.enum(['succeeded', 'failed']),
  outputs: z.record(z.unknown()).optional(),
  error: HostJobErrorDetailSchema.optional(),
  durationMs: z.number().int().min(0),
  platformCostMinor: MinorCurrencySchema,
  resourceUsage: HostJobResourceUsageSchema.optional(),
  receiptId: NonEmptyStringSchema.optional(),
});

export const HostJobStatusSchema = z.union([
  HostJobActiveStatusSchema,
  HostJobCompletionStatusSchema,
]);
export type HostJobStatus = z.infer<typeof HostJobStatusSchema>;

/**
 * Host job specification for L2/L3 execution.
 */
export const HostJobSpecSchema = z.object({
  runId: NonEmptyStringSchema,
  helperId: NonEmptyStringSchema,
  helperVersion: z.string(),
  tenantId: NonEmptyStringSchema,
  builderTenantId: NonEmptyStringSchema,
  image: NonEmptyStringSchema,
  profile: HostProfileSchema,
  runToken: NonEmptyStringSchema,
  inputs: z.record(z.unknown()),
  metadata: z.record(z.unknown()).optional(),
  env: z.record(z.string()).optional(),
  secrets: z.array(NonEmptyStringSchema).optional(),
  timeoutSeconds: z.number().int().min(1).optional(),
  pullPolicy: z.enum(['Always', 'IfNotPresent', 'Never']).optional(),
  entrypoint: z.array(z.string()).optional(),
  command: z.array(z.string()).optional(),
});

export type HostJobSpec = z.infer<typeof HostJobSpecSchema>;

/**
 * Host requirements for helper execution.
 */
export const HostRequirementSchema = z.object({
  /** Execution level: L1 (webhook), L2 (native), L3 (trusted) */
  level: ExecutionLevelSchema.default('L1'),
  /** Preferred regions for execution */
  regions: z.array(NonEmptyStringSchema).optional(),
  /** Runtime identifier (for BYOH hosts) */
  runtime: z.string().optional(),
  /** Resource profile for L2/L3 execution */
  profile: HostProfileSchema.optional(),
  /** Container configuration (required for L2/L3) */
  container: ContainerConfigSchema.optional(),
  /** Webhook configuration (required for L1) */
  webhook: WebhookConfigSchema.optional(),
  /** Minimum host attestation level for L3 */
  attestation_level: z.enum(['none', 'tpm', 'sgx']).optional(),
});

export type HostRequirement = z.infer<typeof HostRequirementSchema>;

// ─────────────────────────────────────────────────────────────────────────────
// Layer 1: Interaction Streams
// ─────────────────────────────────────────────────────────────────────────────

/**
 * Schema for an interaction input — what the helper asks for mid-run.
 * Uses the same type vocabulary as manifest inputs for consistency.
 */
const InteractionInputSchema = z.discriminatedUnion('type', [
  z.object({
    type: z.literal('string'),
    name: SlugSchema,
    label: z.string().optional(),
    description: z.string().optional(),
    required: z.boolean().default(true),
    default: z.string().optional(),
  }),
  z.object({
    type: z.literal('enum'),
    name: SlugSchema,
    label: z.string().optional(),
    description: z.string().optional(),
    required: z.boolean().default(true),
    options: z.array(z.object({ value: NonEmptyStringSchema, label: z.string().optional() })).min(1),
    multi: z.boolean().default(false),
    dynamic: z.boolean().default(false),
    default: z.union([NonEmptyStringSchema, z.array(NonEmptyStringSchema)]).optional(),
  }),
  z.object({
    type: z.literal('boolean'),
    name: SlugSchema,
    label: z.string().optional(),
    description: z.string().optional(),
    default: z.boolean().optional(),
  }),
  z.object({
    type: z.literal('json'),
    name: SlugSchema,
    label: z.string().optional(),
    description: z.string().optional(),
    required: z.boolean().default(true),
    schema_ref: UrlSchema.optional(),
  }),
  z.object({
    type: z.literal('file'),
    name: SlugSchema,
    label: z.string().optional(),
    description: z.string().optional(),
    accept: z.array(z.string()).min(1),
    max_size_mb: z.number().int().min(1).max(512).default(25),
  }),
]);

export type InteractionInput = z.infer<typeof InteractionInputSchema>;

/**
 * An interaction point is a declared moment where a running helper can
 * pause and request external input (human or agent).
 *
 * Interaction points are modeled as Temporal signals: the workflow emits
 * an interaction request and waits for a response signal (with timeout).
 */
export const InteractionPointSchema = z.object({
  /** Stable identifier for this interaction point (unique within manifest). */
  name: SlugSchema,

  /** Human-readable label shown in UI or agent negotiation. */
  label: z.string().optional(),

  /** Description of what this interaction point asks for. */
  description: z.string().max(2000).optional(),

  /** When this interaction fires. */
  trigger: z.enum([
    'always',
    'conditional',
    'on_ambiguity',
    'on_error',
    'on_threshold',
  ]).default('always'),

  /** Condition expression (evaluated at runtime when trigger=conditional). */
  condition_expr: z.string().optional(),

  /** The inputs requested during this interaction. */
  inputs: z.array(InteractionInputSchema).min(1),

  /** How long to wait for a response before applying the default action. */
  timeout_seconds: z.number().int().min(5).max(86400).default(300),

  /** What happens if no response is received within timeout. */
  timeout_action: z.enum([
    'use_defaults',
    'skip',
    'fail',
    'auto_approve',
  ]).default('fail'),

  /** Who can respond: human only, agent only, or either. */
  responder: z.enum(['human', 'agent', 'any']).default('any'),

  /** Priority/urgency hint for UI rendering. */
  priority: z.enum(['low', 'normal', 'high', 'critical']).default('normal'),

  /**
   * Whether this interaction point requires approval-level trust.
   * If true, the response is recorded with the same audit guarantees as
   * the approvals system (actor attribution, payload hash, immutability).
   */
  requires_approval: z.boolean().default(false),
});

export type InteractionPoint = z.infer<typeof InteractionPointSchema>;

// ─────────────────────────────────────────────────────────────────────────────
// Layer 2: Agent Protocol (Agent-to-Agent Capabilities)
// ─────────────────────────────────────────────────────────────────────────────

/**
 * Delegation policy controls which helpers this agent can invoke as sub-agents.
 */
export const DelegationPolicySchema = z.object({
  /** Whether this helper can delegate work to other helpers. */
  enabled: z.boolean().default(false),

  /** Maximum delegation depth (prevents infinite recursion). */
  max_depth: z.number().int().min(1).max(10).default(3),

  /** Allow-list of helper IDs that can be invoked as sub-agents. */
  allowed_helpers: z.array(NonEmptyStringSchema).default([]),

  /** Allow-list of helper categories for broader delegation. */
  allowed_categories: z.array(NonEmptyStringSchema).default([]),

  /**
   * Whether the agent can discover helpers at runtime (within allow-lists).
   * If false, only explicitly listed helpers can be invoked.
   */
  runtime_discovery: z.boolean().default(false),

  /**
   * Budget allocation strategy for sub-agent runs.
   * - proportional: sub-agent budget is a fraction of remaining parent budget
   * - fixed_ceiling: each sub-agent gets at most this amount
   * - unlimited: sub-agents share the parent's full remaining budget
   */
  budget_strategy: z.enum(['proportional', 'fixed_ceiling', 'unlimited']).default('proportional'),

  /** Per-sub-agent budget ceiling in minor units (used with fixed_ceiling strategy). */
  per_agent_budget_minor: MinorCurrencySchema.optional(),
});

export type DelegationPolicy = z.infer<typeof DelegationPolicySchema>;

/**
 * Agent capabilities describe the agentic behavior of this helper.
 */
export const AgentCapabilitiesSchema = z.object({
  /**
   * Whether this helper operates as an agent (iterative execution with
   * reasoning loops) vs. a simple function (input → output).
   */
  agentic: z.boolean().default(false),

  /** Delegation policy for invoking sub-agents. */
  delegation: DelegationPolicySchema.optional(),

  /**
   * Whether this helper can be invoked as a sub-agent by other helpers.
   * Controls visibility in the agent discovery protocol.
   */
  callable: z.boolean().default(true),

  /**
   * Declared tools/capabilities this agent can use, beyond sub-agent delegation.
   * Informational for marketplace display and agent negotiation.
   */
  tools: z
    .array(
      z.object({
        name: NonEmptyStringSchema,
        description: z.string().optional(),
        category: z.string().optional(),
      }),
    )
    .default([]),

  /**
   * Communication protocols supported for agent-to-agent interaction.
   * - structured: JSON-schema inputs/outputs (default, compatible with all helpers)
   * - streaming: Token-level streaming for LLM-based agents
   * - negotiation: Supports multi-round negotiation before committing to a run
   */
  protocols: z
    .array(z.enum(['structured', 'streaming', 'negotiation']))
    .default(['structured']),

  /**
   * Maximum number of interaction rounds per run.
   * Prevents runaway agent loops while allowing iterative refinement.
   */
  max_interaction_rounds: z.number().int().min(1).max(100).default(10),

  /**
   * Maximum number of concurrent sub-agent runs.
   */
  max_concurrent_sub_agents: z.number().int().min(1).max(20).default(5),
});

export type AgentCapabilities = z.infer<typeof AgentCapabilitiesSchema>;

// ─────────────────────────────────────────────────────────────────────────────
// Layer 3: Memory & Adaptation
// ─────────────────────────────────────────────────────────────────────────────

/**
 * Memory scope defines the granularity of memory retention.
 * - global: Shared across all tenants (e.g., model fine-tuning data)
 * - tenant: Scoped to a single tenant (e.g., learned preferences)
 * - user: Scoped to a specific user within a tenant
 * - session: Scoped to a conversation/session (ephemeral)
 */
export const MemoryScopeSchema = z.enum(['global', 'tenant', 'user', 'session']);
export type MemoryScope = z.infer<typeof MemoryScopeSchema>;

/**
 * A memory namespace groups related memories under a key.
 */
const MemoryNamespaceSchema = z.object({
  /** Stable identifier for this namespace. */
  name: SlugSchema,

  /** Human-readable description. */
  description: z.string().optional(),

  /** Scope of memory retention. */
  scope: MemoryScopeSchema,

  /** Maximum number of entries retained in this namespace. */
  max_entries: z.number().int().min(1).max(100000).default(1000),

  /** Time-to-live for entries in seconds (0 = no expiry). */
  ttl_seconds: z.number().int().min(0).default(0),

  /**
   * Schema for memory entries (JSON Schema reference).
   * When set, entries are validated against this schema before storage.
   */
  schema_ref: UrlSchema.optional(),
});

/**
 * Feedback configuration for quality signals and adaptation.
 */
const FeedbackConfigSchema = z.object({
  /** Whether the helper accepts post-run feedback from users. */
  enabled: z.boolean().default(false),

  /**
   * Feedback types accepted.
   * - rating: Numeric score (1-5)
   * - thumbs: Binary thumbs up/down
   * - text: Free-form text feedback
   * - correction: Structured correction of outputs
   */
  types: z
    .array(z.enum(['rating', 'thumbs', 'text', 'correction']))
    .default(['thumbs']),

  /**
   * Whether feedback can influence future runs for the same tenant.
   * Requires memory.enabled to be true.
   */
  adaptive: z.boolean().default(false),
});

/**
 * Memory configuration for the helper.
 */
export const MemoryConfigSchema = z.object({
  /** Whether memory is enabled for this helper. */
  enabled: z.boolean().default(false),

  /** Memory namespaces (each with its own scope, TTL, and limits). */
  namespaces: z.array(MemoryNamespaceSchema).default([]),

  /** Feedback configuration for learning from run outcomes. */
  feedback: FeedbackConfigSchema.optional(),

  /**
   * Context sources that can be auto-populated from prior runs.
   * - run_history: Previous runs of this helper for the same tenant/user
   * - interaction_history: Past interaction responses
   * - feedback_history: Past feedback and corrections
   */
  context_sources: z
    .array(z.enum(['run_history', 'interaction_history', 'feedback_history']))
    .default([]),

  /**
   * Maximum context window (in tokens) for memory-augmented runs.
   * Controls how much historical context is injected into the run.
   */
  max_context_tokens: z.number().int().min(0).max(128000).default(4096),
});

export type MemoryConfig = z.infer<typeof MemoryConfigSchema>;

// ─────────────────────────────────────────────────────────────────────────────
// Onboarding Configuration
// ─────────────────────────────────────────────────────────────────────────────

/**
 * Onboarding configuration for automatic installation.
 * Controls how the helper is installed when a new tenant is created.
 */
export const ManifestOnboardingSchema = z
  .object({
    /**
     * Whether this helper should be auto-installed for new tenants.
     * Default: false (must be explicitly enabled in manifest)
     */
    auto_install: z.boolean().default(false),
    /**
     * Which surfaces to auto-install for.
     * If not specified and auto_install is true, uses platform defaults.
     */
    auto_install_surfaces: z
      .array(z.enum(['console', 'hosted', 'embed', 'api', 'slack', 'notion']))
      .optional(),
    /**
     * Whether this helper should be featured in the marketplace.
     */
    featured: z.boolean().default(false),
    /**
     * Custom onboarding instructions shown during install.
     */
    setup_instructions: z.string().max(2000).optional(),
    /**
     * URL to external setup documentation.
     */
    setup_url: UrlSchema.optional(),
  })
  .optional();

export const HelperManifestSchema = z.object({
  schema: z.literal('temir.manifest.v1'),
  name: SlugSchema,
  version: z.string(),
  description: z.string().max(2000),
  long_description: z.string().max(10000).optional(),
  categories: z.array(NonEmptyStringSchema).default([]),
  surfaces: z.array(z.enum(['slack', 'notion', 'hosted', 'embed', 'api'])).min(1),
  owner_account_id: NonEmptyStringSchema,
  inputs: z.array(ManifestInputSchema).default([]),
  outputs: z.array(ManifestOutputSchema).default([]),
  permissions: ManifestPermissionsSchema.optional(),
  pricing: ManifestPricingSchema,
  resale: ManifestResaleSchema.optional(),
  dependencies: z.array(ManifestDependencySchema).default([]),
  guardrails: z
    .object({
      budgets: z
        .object({
          max_budget_minor: MinorCurrencySchema.optional(),
          currency: CurrencyCodeSchema.optional(),
        })
        .optional(),
      data_classes: z.array(NonEmptyStringSchema).default([]),
      dry_run_supported: z.boolean().default(false),
    })
    .optional(),
  host_requirements: HostRequirementSchema.default({ level: 'L1' }),
  receipt: z
    .object({
      redact: z.array(NonEmptyStringSchema).default([]),
      sample_url: UrlSchema.optional(),
    })
    .optional(),
  resale_terms_url: UrlSchema.optional(),
  /**
   * Onboarding configuration for automatic installation.
   */
  onboarding: ManifestOnboardingSchema,
  created_at: IsoDateTimeSchema.optional(),
  updated_at: IsoDateTimeSchema.optional(),

  // ───────────────────────────────────────────────────────────────────────────
  // Universal Model Adapter (UMA) — connects Temir to any AI model
  // ───────────────────────────────────────────────────────────────────────────

  /**
   * Primary modality transformation of this helper/model.
   * Used by the catalog for filtering and by the orchestrator for
   * selecting the right model for a task.
   */
  model_type: z.enum([
    'text-to-text', 'text-to-image', 'text-to-video', 'text-to-audio',
    'text-to-3d', 'text-to-code', 'image-to-text', 'image-to-image',
    'audio-to-text', 'video-to-text', 'multimodal', 'interactive',
    'structured', 'generative',
  ]).optional(),

  /**
   * Model adapter configuration. Defines how the platform connects
   * to and communicates with this AI model. When present, the platform
   * uses the Universal Model Adapter protocol instead of the standard
   * webhook/container dispatch.
   *
   * Schema defined in packages/protocol/src/adapter/index.ts
   */
  adapter: z.object({
    type: z.enum(['http', 'streaming', 'websocket', 'grpc', 'async_job', 'file_exchange', 'embedded', 'custom']),
    endpoint: UrlSchema.optional(),
    provider: NonEmptyStringSchema.optional(),
    model_id: NonEmptyStringSchema.optional(),
    auto_config: z.boolean().default(false),
    auth: z.object({
      type: z.enum(['api_key', 'oauth2', 'hmac', 'none']),
    }).passthrough().optional(),
    input_mapping: z.record(z.string()).optional(),
    output_mapping: z.record(z.string()).optional(),
    timeout_ms: z.number().int().min(1000).max(3600000).default(30000),
    retry_policy: z.object({
      max_retries: z.number().int().min(0).max(5).default(2),
      backoff_ms: z.number().int().min(100).default(1000),
    }).optional(),
    poll_interval_ms: z.number().int().min(500).optional(),
    callback_url: UrlSchema.optional(),
    headers: z.record(z.string()).optional(),
  }).optional(),

  /**
   * Model capabilities declaration. Describes what this model can do,
   * its input/output types, and interaction modes. Used by the orchestrator
   * and the catalog search API for model selection.
   */
  model_capabilities: z.object({
    input_types: z.array(z.string()).min(1),
    output_types: z.array(z.string()).min(1),
    interaction_modes: z.array(z.enum([
      'request_response', 'streaming', 'progressive',
      'bidirectional', 'async', 'batch',
    ])).min(1),
    supports_cancellation: z.boolean().default(false),
    supports_streaming: z.boolean().default(false),
    supports_interaction: z.boolean().default(false),
    supports_progress: z.boolean().default(false),
    max_input_size: z.number().int().positive().optional(),
    max_output_size: z.number().int().positive().optional(),
    estimated_latency_ms: z.number().int().positive().optional(),
  }).optional(),

  // ───────────────────────────────────────────────────────────────────────────
  // Agent Evolution: Interaction Streams, Agent Protocol, Memory
  // ───────────────────────────────────────────────────────────────────────────

  /**
   * Interaction points declared by the helper.
   * Each interaction point defines a moment where the run can pause and
   * request input from a human or calling agent before continuing.
   *
   * This enables mid-run steering, confirmations, clarifications, and
   * approval gates without breaking the receipt/ledger model.
   */
  interactions: z
    .array(InteractionPointSchema)
    .default([])
    .describe('Declared interaction points where the run may request external input'),

  /**
   * Agent capabilities describe what this helper can do as an autonomous agent,
   * including whether it can invoke sub-agents, be invoked as a sub-agent,
   * and what protocols it supports for agent-to-agent communication.
   */
  agent: AgentCapabilitiesSchema.optional(),

  /**
   * Memory configuration controls whether and how the helper retains
   * context across runs for a given tenant, user, or globally.
   */
  memory: MemoryConfigSchema.optional(),
});

export type HelperManifest = z.infer<typeof HelperManifestSchema>;
export type HelperManifestInput = z.input<typeof HelperManifestSchema>;
export type HelperManifestOutput = z.output<typeof HelperManifestSchema>;

/**
 * Pricing configuration for an installation.
 * Currently aliases ManifestPricingSchema as they share the same structure.
 */
export const InstallPricingTrialSchema = z.object({
  runs_limit: z.number().int().min(1).optional(),
  credits_limit_minor: MinorCurrencySchema.optional(),
  until: IsoDateTimeSchema.optional(),
});

export const InstallPricingSchema = z.object({
  mode: z.enum(['free', 'trial', 'paid']).default('paid'),
  paid_price_minor: MinorCurrencySchema.optional(),
  currency: CurrencyCodeSchema.default('USD'),
  trial: InstallPricingTrialSchema.optional(),
});

export type InstallPricing = z.infer<typeof InstallPricingSchema>;
