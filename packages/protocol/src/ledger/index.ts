import { z } from 'zod';
import {
    CurrencyCodeSchema,
    IsoDateTimeSchema,
    MinorCurrencySchema,
    NonEmptyStringSchema,
} from '../manifest/index.js';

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
            (entries: z.infer<typeof LedgerEntrySchema>[]) =>
                entries.reduce((sum, entry) => {
                    const sign = entry.direction === 'debit' ? 1 : -1;
                    return sum + sign * entry.minor;
                }, 0) === 0,
            { message: 'double-entry ledger must balance to zero' },
        ),
});

export type LedgerPosting = z.infer<typeof LedgerPostingSchema>;
