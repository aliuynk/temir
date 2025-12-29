import { z } from 'zod';
import { CurrencyCodeSchema, NonEmptyStringSchema } from '../manifest/index.js';

const RunTokenAudienceSchema = z.union([
    z.enum(['hosts', 'proxies']),
    z.array(z.enum(['hosts', 'proxies'])).min(1),
]);

/**
 * Run Token Contract (JWT Payload)
 */
export const RunTokenSchema = z.object({
    iss: z.string().min(1),
    sub: NonEmptyStringSchema, // run_id
    aud: RunTokenAudienceSchema,
    iat: z.number().int(),
    exp: z.number().int(),
    helper_id: NonEmptyStringSchema,
    version: z.string(),
    install_id: NonEmptyStringSchema,
    tenant_id: NonEmptyStringSchema,
    surface: NonEmptyStringSchema,
    allow_connectors: z.array(NonEmptyStringSchema).default([]),
    allow_domains: z.array(NonEmptyStringSchema).default([]),
    data_classes: z.array(NonEmptyStringSchema).default([]),
    // Budget limits for this specific execution
    max_budget_minor: z.number().int().default(0), // 0 = unlimited/inherit
    currency: CurrencyCodeSchema.default('USD'),
    max_duration_ms: z.number().int().default(30000),
    max_model_tokens: z.number().int().default(0),
    // Policy overrides
    rate_limit_strategy: z.enum(['reject', 'queue']).default('reject'),
    sandbox: z.boolean().default(false),
    // Opaque user context passed through to helper
    user_context: z.record(z.unknown()).optional(),
    jti: z.string(),
});

export type RunTokenClaims = z.infer<typeof RunTokenSchema>;
