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

const HostProfileSchema = z.enum([
  'container_small',
  'container_medium',
  'container_large',
  'job_medium',
]);

export const HostRequirementSchema = z.object({
  level: z.enum(['L1', 'L2', 'L3']).default('L1'),
  regions: z.array(NonEmptyStringSchema).optional(),
  runtime: z.string().optional(),
  profile: HostProfileSchema.optional(),
});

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
    auto_install_surfaces: z.array(z.enum(['console', 'hosted', 'embed', 'api', 'slack', 'notion'])).optional(),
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
  schema: z.literal('ac.manifest.v1'),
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
});

export type HelperManifest = z.infer<typeof HelperManifestSchema>;
export type HelperManifestInput = z.input<typeof HelperManifestSchema>;
export type HelperManifestOutput = z.output<typeof HelperManifestSchema>;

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
  schema: z.literal('ac.receipt.v1'),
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
export * from './form-utils';
