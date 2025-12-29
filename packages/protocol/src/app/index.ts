import { z } from 'zod';
import {
    CurrencyCodeSchema,
    IsoDateTimeSchema,
    MinorCurrencySchema,
    NonEmptyStringSchema,
    SlugSchema,
    UrlSchema
} from '../manifest/index.js';

const AppSurfaceSchema = z.enum(['console', 'slack', 'notion', 'hosted', 'embed', 'api']);
export type AppSurface = z.infer<typeof AppSurfaceSchema>;

const AppEnumStaticOptionsSchema = z
    .array(z.object({ value: NonEmptyStringSchema, label: z.string().optional() }))
    .min(1);

const AppEnumPickerOptionsSchema = z.object({
    picker_id: NonEmptyStringSchema,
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
    input_mapping: z.record(SlugSchema).optional(),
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
