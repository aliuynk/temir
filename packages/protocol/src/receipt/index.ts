import { z } from 'zod';
import {
    CurrencyCodeSchema,
    IsoDateTimeSchema,
    MinorCurrencySchema,
    MoneyValueSchema,
    NonEmptyStringSchema,
} from '../manifest/index.js';

/**
 * Receipt verification status.
 */
export const ReceiptVerificationStatusSchema = z.enum([
    'valid',
    'invalid_signature',
    'invalid_hash',
    'unknown_host',
]);

export type ReceiptVerificationStatus = z.infer<typeof ReceiptVerificationStatusSchema>;

/**
 * Receipt Data Contract
 */
export const ReceiptInputValueSchema = z.union([
    z.string(),
    z.number(),
    z.boolean(),
    z.array(z.string()),
    z.record(z.unknown()),
]);

export const ReceiptStepSchema = z.object({
    name: NonEmptyStringSchema,
    system: NonEmptyStringSchema, // "n8n", "postgres", "openai"
    duration_ms: z.number().int().min(0),
    summary: z.string().optional(),
    cost_minor: MinorCurrencySchema.default(0),
    external_id: z.string().optional(), // Execution ID in external system
});

export const ReceiptResultSchema = z.discriminatedUnion('status', [
    z.object({
        status: z.literal('ok'),
        outputs: z.record(z.unknown()).optional(),
    }),
    z.object({
        status: z.literal('error'),
        error: z.object({
            code: NonEmptyStringSchema,
            message: z.string(),
            details: z.record(z.unknown()).optional(),
        }),
    }),
]);

export const ReceiptHostSchema = z.object({
    id: NonEmptyStringSchema,
    runtime: NonEmptyStringSchema, // "host-agent-go v1.2"
    region: z.string().optional(),
    attestation: z
        .object({
            type: z.enum(['tpm', 'sgx', 'none']),
            hash: z.string().optional(),
        })
        .optional(),
});

export const ReceiptSignatureSchema = z.object({
    alg: z.enum(['EdDSA', 'ES256']),
    kid: NonEmptyStringSchema, // Key ID of the host
    jws: NonEmptyStringSchema, // Compact JWS string
});

export const ReceiptRoyaltySchema = z.object({
    target: NonEmptyStringSchema, // Platform account ID of recipient
    role: z.enum(['builder', 'platform', 'referrer']), // Reason for royalty
    amount: MoneyValueSchema,
});

export const ReceiptSchema = z.object({
    schema: z.literal('temir.receipt.v1'),
    run_id: NonEmptyStringSchema,
    helper: z.object({ id: NonEmptyStringSchema, version: z.string() }),
    tenant_id: NonEmptyStringSchema,
    /**
     * Surface where the run originated.
     * Matches the HelperManifestSchema.surfaces enum + 'console'.
     */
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

export const ReceiptUnsignedSchema = ReceiptSchema.omit({ signature: true });

export type Receipt = z.infer<typeof ReceiptSchema>;
export type ReceiptJsonV1 = Receipt;
export type ReceiptUnsignedJsonV1 = z.infer<typeof ReceiptUnsignedSchema>;
export type ReceiptResult = z.infer<typeof ReceiptResultSchema>;
export type ReceiptStep = z.infer<typeof ReceiptStepSchema>;
