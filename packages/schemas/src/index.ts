import { z } from 'zod';

export const HelperManifestSchema = z.object({
  name: z.string(),
  version: z.string(),
  description: z.string().optional(),
  inputs: z
    .array(
      z.object({
        name: z.string(),
        type: z.enum(['file', 'string', 'number', 'boolean']),
      }),
    )
    .default([]),
  outputs: z
    .array(
      z.object({ name: z.string(), type: z.enum(['string', 'number', 'boolean']) }),
    )
    .default([]),
  permissions: z.record(z.any()).optional(),
  pricing: z
    .object({ model: z.literal('per_run'), amount_usd: z.number().min(0) })
    .optional(),
  resale: z
    .object({ allowed: z.boolean().default(true), min_price_usd: z.number().min(0).default(0) })
    .optional(),
  dependencies: z
    .array(z.object({ part: z.string(), version: z.string(), split_pct: z.number() }))
    .optional(),
});

export type HelperManifestInput = z.input<typeof HelperManifestSchema>;
export type HelperManifestOutput = z.output<typeof HelperManifestSchema>;


