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

const UrlSchema = z.string().url();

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
  /**
   * Optional hint for how this helper is executed (used by UIs/surfaces to set RunSource).
   *
   * Keep this flexible: we intentionally accept arbitrary strings so the protocol
   * can evolve without forcing schema churn.
   */
  source: z
    .object({
      type: NonEmptyStringSchema,
    })
    .optional(),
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
});

export type HelperManifest = z.infer<typeof HelperManifestSchema>;
export type HelperManifestInput = z.input<typeof HelperManifestSchema>;
export type HelperManifestOutput = z.output<typeof HelperManifestSchema>;

/**
 * Declarative App Contract
 *
 * Apps are platform-rendered experiences that orchestrate one-or-many helper runs.
 * Apps are declarative (no arbitrary UI code) and keep Temir's core invariant intact:
 * runs remain atomic, auditable, and billable via receipts + ledger.
 */
const AppSurfaceSchema = z.enum(['console', 'slack', 'notion', 'hosted', 'embed', 'api']);
export type AppSurface = z.infer<typeof AppSurfaceSchema>;

const AppEnumStaticOptionsSchema = z
  .array(z.object({ value: NonEmptyStringSchema, label: z.string().optional() }))
  .min(1);

const AppEnumPickerOptionsSchema = z.object({
  picker_id: NonEmptyStringSchema,
  /**
   * Optional dependency mapping for picker execution.
   * Keys are dependency names expected by the picker; values are app input names.
   */
  depends_on: z.record(SlugSchema).optional(),
});

const AppInputBaseSchema = z.object({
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

const AppStringInputSchema = AppInputBaseSchema.extend({
  type: z.literal('string'),
  multiline: z.boolean().default(false),
  min_length: z.number().int().min(0).optional(),
  max_length: z.number().int().positive().optional(),
  default: z.string().optional(),
});

const AppEnumInputSchema = AppInputBaseSchema.extend({
  type: z.literal('enum'),
  /**
   * Supports both static options and picker-backed dynamic options.
   *
   * - Static: [{ value, label? }, ...]
   * - Picker: { picker_id, depends_on? }
   */
  options: z.union([AppEnumStaticOptionsSchema, AppEnumPickerOptionsSchema]),
  multi: z.boolean().default(false),
  default: NonEmptyStringSchema.optional(),
});

const AppNumberInputSchema = AppInputBaseSchema.extend({
  type: z.literal('number'),
  min: z.number().optional(),
  max: z.number().optional(),
  step: z.number().positive().optional(),
  default: z.number().optional(),
});

const AppBooleanInputSchema = AppInputBaseSchema.extend({
  type: z.literal('boolean'),
  default: z.boolean().optional(),
});

const AppFileInputSchema = AppInputBaseSchema.extend({
  type: z.literal('file'),
  accept: z.array(z.string()).min(1),
  max_size_mb: z.number().int().min(1).max(512).default(25),
});

const AppJsonInputSchema = AppInputBaseSchema.extend({
  type: z.literal('json'),
  schema_ref: UrlSchema.optional(),
});

export const AppInputSchema = z.discriminatedUnion('type', [
  AppStringInputSchema,
  AppEnumInputSchema,
  AppNumberInputSchema,
  AppBooleanInputSchema,
  AppFileInputSchema,
  AppJsonInputSchema,
]);

const AppPageTypeSchema = z.enum(['dashboard', 'runs_list']);

const AppPageSchema = z.object({
  id: SlugSchema,
  title: NonEmptyStringSchema,
  type: AppPageTypeSchema,
  /**
   * Optional filters for platform-provided list pages.
   */
  filters: z
    .object({
      helper_id: SlugSchema.optional(),
    })
    .optional(),
});

const AppNavigationSchema = z.object({
  pages: z.array(AppPageSchema).min(1),
});

const AppActionSchema = z.object({
  id: SlugSchema,
  title: NonEmptyStringSchema,
  description: z.string().optional(),
  helper: z.object({
    id: SlugSchema,
    version: z.string().optional(),
  }),
  /**
   * Mapping of app input name -> helper input name.
   * If omitted, the platform assumes identity mapping by name for any shared fields.
   */
  input_mapping: z.record(SlugSchema).optional(),
  /**
   * Optional navigation target after a run is created.
   */
  result_page_id: SlugSchema.optional(),
});

export const AppPricingSchema = z.discriminatedUnion('model', [
  z.object({
    model: z.literal('free'),
  }),
  z.object({
    model: z.literal('subscription'),
    amount_minor: MinorCurrencySchema.min(0),
    currency: CurrencyCodeSchema.default('USD'),
    interval: z.enum(['month', 'year']),
    per_seat: z.boolean().default(false),
  }),
]);

export const AppManifestSchema = z.object({
  schema: z.literal('temir.app.v1'),
  name: SlugSchema,
  version: z.string(),
  description: z.string().max(2000),
  long_description: z.string().max(10000).optional(),
  owner_account_id: NonEmptyStringSchema,
  surfaces: z.array(AppSurfaceSchema).min(1),
  navigation: AppNavigationSchema,
  actions: z.array(AppActionSchema).min(1),
  inputs: z.array(AppInputSchema).default([]),
  pricing: AppPricingSchema.optional(),
  created_at: IsoDateTimeSchema.optional(),
  updated_at: IsoDateTimeSchema.optional(),
});

export type AppManifest = z.infer<typeof AppManifestSchema>;
export type AppManifestInput = z.input<typeof AppManifestSchema>;
export type AppManifestOutput = z.output<typeof AppManifestSchema>;

/**
 * Receipt Contract
 */
const ReceiptInputValueSchema = z.union([
  z.string(),
  z.number(),
  z.boolean(),
  z.null(),
  z.object({
    hash: z.string(),
    presigned_url: UrlSchema.optional(),
    redacted: z.boolean().optional(),
  }),
]);

const ReceiptStepSchema = z.object({
  name: NonEmptyStringSchema,
  system: NonEmptyStringSchema,
  version: z.string().optional(),
  workflow_url: UrlSchema.optional(),
  execution_id: z.string().optional(),
  duration_ms: z.number().int().min(0).optional(),
  summary: z.string().optional(),
  metadata: z.record(z.unknown()).optional(),
});

const ReceiptResultSchema = z.discriminatedUnion('status', [
  z.object({
    status: z.literal('ok'),
    outputs: z.record(z.unknown()).default({}),
  }),
  z.object({
    status: z.literal('error'),
    error_code: NonEmptyStringSchema,
    message: z.string(),
    outputs: z.record(z.unknown()).optional(),
  }),
]);

const ReceiptRoyaltySchema = z.object({
  publisher: NonEmptyStringSchema,
  account_id: NonEmptyStringSchema,
  artifact: NonEmptyStringSchema,
  minor: MinorCurrencySchema,
  currency: CurrencyCodeSchema.default('USD'),
});

const ReceiptHostSchema = z.object({
  id: NonEmptyStringSchema,
  runtime: z.string(),
  region: z.string().optional(),
  attestation: z
    .object({
      type: z.enum(['none', 'hardware', 'software']).default('none'),
      evidence_url: UrlSchema.optional(),
    })
    .optional(),
});

const ReceiptSignatureSchema = z.object({
  alg: z.enum(['EdDSA', 'ES256']),
  kid: NonEmptyStringSchema,
  jws: z.string(),
});

export const ReceiptSchema = z.object({
  schema: z.literal('temir.receipt.v1'),
  run_id: NonEmptyStringSchema,
  helper: z.object({ id: NonEmptyStringSchema, version: z.string() }),
  tenant_id: NonEmptyStringSchema,
  surface: z.enum(['slack', 'hosted', 'embed', 'api', 'notion', 'console']),
  timestamps: z.object({
    start: IsoDateTimeSchema,
    end: IsoDateTimeSchema,
  }),
  inputs: z.record(ReceiptInputValueSchema),
  steps: z.array(ReceiptStepSchema).default([]),
  result: ReceiptResultSchema,
  costs: z.object({
    run_minor: MinorCurrencySchema,
    tool_minor: MinorCurrencySchema.default(0),
    platform_take_minor: MinorCurrencySchema.default(0),
    refunds_minor: MinorCurrencySchema.default(0),
    currency: CurrencyCodeSchema.default('USD'),
    model_tokens: z.number().int().min(0).optional(),
  }),
  royalties: z.array(ReceiptRoyaltySchema).default([]),
  privacy: z.object({
    redacted_fields: z.array(NonEmptyStringSchema).default([]),
    notes: z.string().optional(),
  }),
  host: ReceiptHostSchema,
  signature: ReceiptSignatureSchema,
});

export type ReceiptJsonV1 = z.infer<typeof ReceiptSchema>;

/**
 * Unsigned receipt payload (canonical signing input).
 *
 * Receipts are signed over the payload excluding the `signature` field.
 * The stored receipt JSON typically embeds `signature` for portability.
 */
export const ReceiptUnsignedSchema = ReceiptSchema.omit({ signature: true });
export type ReceiptUnsignedJsonV1 = z.infer<typeof ReceiptUnsignedSchema>;

/**
 * Run Token Contract
 */
export const RunTokenSchema = z.object({
  iss: NonEmptyStringSchema,
  sub: NonEmptyStringSchema, // run id
  aud: z.array(NonEmptyStringSchema).default(['hosts', 'proxies']),
  helper_id: NonEmptyStringSchema,
  version: z.string(),
  install_id: NonEmptyStringSchema,
  tenant_id: NonEmptyStringSchema,
  surface: z.enum(['slack', 'notion', 'hosted', 'embed', 'api', 'console']),
  allow_connectors: z.array(NonEmptyStringSchema).default([]),
  allow_domains: z.array(NonEmptyStringSchema).default([]),
  data_classes: z.array(NonEmptyStringSchema).default([]),
  max_budget_minor: MinorCurrencySchema,
  currency: CurrencyCodeSchema.default('USD'),
  max_duration_ms: z.number().int().min(1000),
  max_model_tokens: z.number().int().min(0).optional(),
  rate_limit_strategy: z.enum(['reject', 'queue']).default('reject'),
  sandbox: z.boolean().default(false),
  user_context: z
    .object({
      id: NonEmptyStringSchema,
      role: z.string().optional(),
      locale: z.string().optional(),
    })
    .optional(),
  iat: z.number().int(),
  exp: z.number().int(),
  jti: NonEmptyStringSchema,
});

export type RunTokenClaims = z.infer<typeof RunTokenSchema>;

/**
 * Ledger Contract
 */
export const LedgerDirectionSchema = z.enum(['debit', 'credit']);

export const LedgerAccountTypeSchema = z.enum([
  'asset',
  'liability',
  'equity',
  'revenue',
  'expense',
  'contra',
]);

export const LedgerEntrySchema = z.object({
  entry_id: NonEmptyStringSchema,
  run_id: NonEmptyStringSchema.optional(),
  account_id: NonEmptyStringSchema,
  account_type: LedgerAccountTypeSchema,
  direction: LedgerDirectionSchema,
  minor: MinorCurrencySchema,
  currency: CurrencyCodeSchema.default('USD'),
  ts: IsoDateTimeSchema,
  description: z.string().optional(),
  idempotency_key: NonEmptyStringSchema,
  metadata: z.record(z.unknown()).optional(),
});

export type LedgerEntry = z.infer<typeof LedgerEntrySchema>;

export const LedgerPostingSchema = z.object({
  entries: z
    .array(LedgerEntrySchema)
    .min(2)
    .refine(
      (entries) =>
        entries.reduce((sum, entry) => {
          const sign = entry.direction === 'debit' ? 1 : -1;
          return sum + sign * entry.minor;
        }, 0) === 0,
      { message: 'double-entry ledger must balance to zero' },
    ),
});

/**
 * Install-level pricing configuration
 */
export const InstallPricingSchema = z.object({
  mode: z.enum(['free', 'trial', 'paid']).default('paid'),
  paid_price_minor: MinorCurrencySchema.optional(),
  currency: CurrencyCodeSchema.default('USD'),
  trial: z
    .object({
      runs_limit: z.number().int().min(1).optional(),
      credits_limit_minor: MinorCurrencySchema.optional(),
      until: IsoDateTimeSchema.optional(),
    })
    .optional(),
});

export type InstallPricing = z.infer<typeof InstallPricingSchema>;

/**
 * Run/Receipt API Contracts (UI-facing)
 */
const SurfaceSchema = z.enum(['slack', 'notion', 'hosted', 'embed', 'api', 'console']);

export const RunEventSchema = z.object({
  eventId: NonEmptyStringSchema,
  runId: NonEmptyStringSchema,
  status: NonEmptyStringSchema,
  detail: z.record(z.unknown()).nullable(),
  createdAt: IsoDateTimeSchema,
});

export const CreateRunResponseSchema = z.object({
  runId: NonEmptyStringSchema,
  status: NonEmptyStringSchema,
  surface: SurfaceSchema,
  priceMinor: MinorCurrencySchema,
  currency: CurrencyCodeSchema,
  outputs: z.record(z.unknown()),
  receiptId: z.string().nullable().optional(),
  createdAt: IsoDateTimeSchema,
  updatedAt: IsoDateTimeSchema,
});

export const ReceiptSummarySchema = z.object({
  receiptId: NonEmptyStringSchema,
  hostId: NonEmptyStringSchema,
  createdAt: IsoDateTimeSchema,
  json: z.record(z.unknown()),
  pdfUrl: z.string().url().nullable().optional(),
});

const RunSnapshotSchema = CreateRunResponseSchema.extend({
  status: NonEmptyStringSchema,
});

export const GetRunResponseSchema = z.object({
  run: RunSnapshotSchema,
  receipt: ReceiptSummarySchema.nullable().optional(),
  events: z.array(RunEventSchema),
});

export const CatalogHelperSchema = z.object({
  helperId: NonEmptyStringSchema,
  version: z.string(),
  manifest: HelperManifestSchema,
  createdAt: IsoDateTimeSchema.optional(),
});

export const HostedAppSchema = z.object({
  hostedAppId: NonEmptyStringSchema,
  subdomain: z.string().nullable(),
  installId: NonEmptyStringSchema,
  tenantId: NonEmptyStringSchema,
  helperId: NonEmptyStringSchema,
  helperVersion: NonEmptyStringSchema,
  manifest: HelperManifestSchema,
  priceMinor: MinorCurrencySchema,
  currency: CurrencyCodeSchema,
  theme: z.record(z.unknown()).nullable(),
  published: z.boolean(),
});

export type RunEvent = z.infer<typeof RunEventSchema>;
export type CreateRunResponseDto = z.infer<typeof CreateRunResponseSchema>;
export type ReceiptSummaryDto = z.infer<typeof ReceiptSummarySchema>;
export type GetRunResponseDto = z.infer<typeof GetRunResponseSchema>;
export type CatalogHelperDto = z.infer<typeof CatalogHelperSchema>;
export type HostedAppDto = z.infer<typeof HostedAppSchema>;

// =============================================================================
// Host Controller & Native Execution Contracts
// =============================================================================

/**
 * Resource configuration for each host profile.
 */
export const ResourceConfigSchema = z.object({
  /** CPU request/limit (e.g., '250m', '1000m', '4000m') */
  cpu: z.string(),
  /** Memory request/limit (e.g., '256Mi', '1Gi', '8Gi') */
  memory: z.string(),
  /** GPU count (optional, for gpu_* profiles) */
  gpu: z.number().int().min(0).optional(),
  /** Maximum execution time in seconds */
  timeoutSeconds: z.number().int().min(10).max(7200),
  /** Cost per second in minor units (cents) */
  costPerSecondMinor: z.number().min(0),
});

export type ResourceConfig = z.infer<typeof ResourceConfigSchema>;

/**
 * Host job specification for creating K8s jobs.
 */
export const HostJobSpecSchema = z.object({
  /** Run ID (unique identifier) */
  runId: NonEmptyStringSchema,
  /** Helper ID */
  helperId: NonEmptyStringSchema,
  /** Helper version */
  helperVersion: z.string(),
  /** Tenant ID (buyer) */
  tenantId: NonEmptyStringSchema,
  /** Builder tenant ID (for hosting credits) */
  builderTenantId: NonEmptyStringSchema,
  /** Container image URL */
  image: z.string().min(1),
  /** Image pull policy */
  pullPolicy: z.enum(['Always', 'IfNotPresent', 'Never']).default('IfNotPresent'),
  /** Resource profile */
  profile: HostProfileSchema,
  /** Run Token JWT for Tool Proxy authentication */
  runToken: z.string(),
  /** Helper inputs */
  inputs: z.record(z.unknown()),
  /** Metadata for the run */
  metadata: z.record(z.unknown()).optional(),
  /** Secret names to inject from Vault */
  secrets: z.array(NonEmptyStringSchema).optional(),
  /** Maximum execution time in seconds */
  timeoutSeconds: z.number().int().min(10).max(7200),
  /** Allowed egress domains */
  egressDomains: z.array(z.string()).optional(),
  /** Entry point override */
  entrypoint: z.array(z.string()).optional(),
  /** Command override */
  command: z.array(z.string()).optional(),
  /** Environment variables */
  env: z.record(z.string()).optional(),
});

export type HostJobSpec = z.infer<typeof HostJobSpecSchema>;

/**
 * Host job status returned by the host controller.
 */
export const HostJobStatusSchema = z.discriminatedUnion('phase', [
  z.object({
    phase: z.literal('pending'),
    jobId: NonEmptyStringSchema,
    runId: NonEmptyStringSchema,
    startedAt: IsoDateTimeSchema.optional(),
  }),
  z.object({
    phase: z.literal('running'),
    jobId: NonEmptyStringSchema,
    runId: NonEmptyStringSchema,
    startedAt: IsoDateTimeSchema,
    podName: z.string().optional(),
  }),
  z.object({
    phase: z.literal('succeeded'),
    jobId: NonEmptyStringSchema,
    runId: NonEmptyStringSchema,
    startedAt: IsoDateTimeSchema,
    completedAt: IsoDateTimeSchema,
    outputs: z.record(z.unknown()),
    durationMs: z.number().int().min(0),
    resourceUsage: z
      .object({
        cpuSecondsUsed: z.number().min(0),
        memoryMbSecondsUsed: z.number().min(0),
        gpuSecondsUsed: z.number().min(0).optional(),
      })
      .optional(),
    platformCostMinor: z.number().int().min(0),
  }),
  z.object({
    phase: z.literal('failed'),
    jobId: NonEmptyStringSchema,
    runId: NonEmptyStringSchema,
    startedAt: IsoDateTimeSchema.optional(),
    completedAt: IsoDateTimeSchema,
    error: z.object({
      reason: NonEmptyStringSchema,
      message: z.string(),
      exitCode: z.number().int().optional(),
      retryable: z.boolean().default(false),
    }),
    durationMs: z.number().int().min(0).optional(),
    platformCostMinor: z.number().int().min(0).optional(),
  }),
]);

export type HostJobStatus = z.infer<typeof HostJobStatusSchema>;

/**
 * Dispatch target types for routing runs to different execution modes.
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
    secrets: z.array(NonEmptyStringSchema).optional(),
  }),
  z.object({
    type: z.literal('byoh'),
    hostId: NonEmptyStringSchema,
    endpoint: z.string().url(),
    publicKey: z.string().optional(),
  }),
]);

export type DispatchTarget = z.infer<typeof DispatchTargetSchema>;

/**
 * Extended Run Token claims for L2/L3 execution.
 */
export const ExtendedRunTokenSchema = RunTokenSchema.extend({
  /** Execution level for this run */
  execution_level: ExecutionLevelSchema,
  /** Builder tenant ID (for hosting credits) */
  builder_tenant_id: NonEmptyStringSchema,
  /** Container image (for L2/L3) */
  container_image: z.string().optional(),
  /** Resource profile (for L2/L3) */
  resource_profile: HostProfileSchema.optional(),
  /** Estimated platform cost in minor units */
  estimated_cost_minor: MinorCurrencySchema.optional(),
  /** Host ID (for BYOH) */
  assigned_host_id: NonEmptyStringSchema.optional(),
});

export type ExtendedRunTokenClaims = z.infer<typeof ExtendedRunTokenSchema>;

/**
 * Hosting credits balance response.
 */
export const HostingBalanceSchema = z.object({
  tenantId: NonEmptyStringSchema,
  balanceMinor: z.number().int(),
  currency: CurrencyCodeSchema.default('USD'),
  reservedMinor: z.number().int().default(0),
  availableMinor: z.number().int(),
  updatedAt: IsoDateTimeSchema,
});

export type HostingBalance = z.infer<typeof HostingBalanceSchema>;

/**
 * Resource profile configurations (exported as constant).
 */
export const RESOURCE_PROFILES: Record<HostProfile, ResourceConfig> = {
  container_small: {
    cpu: '250m',
    memory: '256Mi',
    timeoutSeconds: 60,
    costPerSecondMinor: 0.1, // $0.001/sec = $0.06/min
  },
  container_medium: {
    cpu: '1000m',
    memory: '1Gi',
    timeoutSeconds: 300,
    costPerSecondMinor: 0.5, // $0.005/sec = $0.30/min
  },
  container_large: {
    cpu: '4000m',
    memory: '8Gi',
    timeoutSeconds: 600,
    costPerSecondMinor: 2, // $0.02/sec = $1.20/min
  },
  job_medium: {
    cpu: '2000m',
    memory: '4Gi',
    timeoutSeconds: 1800,
    costPerSecondMinor: 1, // $0.01/sec = $0.60/min
  },
  job_large: {
    cpu: '4000m',
    memory: '16Gi',
    timeoutSeconds: 3600,
    costPerSecondMinor: 3, // $0.03/sec = $1.80/min
  },
  gpu_small: {
    cpu: '2000m',
    memory: '8Gi',
    gpu: 1,
    timeoutSeconds: 600,
    costPerSecondMinor: 10, // $0.10/sec = $6.00/min
  },
};

export * from './form-utils';
