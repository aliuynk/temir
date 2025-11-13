import { randomUUID } from 'node:crypto';

import type { LedgerEntry } from '@ac/schemas';
import { LedgerPostingSchema } from '@ac/schemas';
import { Injectable, Logger } from '@nestjs/common';

import { LedgerDbService } from '../../database';

type LedgerEntryInput = Omit<LedgerEntry, 'entry_id' | 'ts'> & {
  entry_id?: string;
  ts?: string;
};

@Injectable()
export class LedgerService {
  private readonly logger = new Logger(LedgerService.name);

  constructor(private readonly ledgerDb: LedgerDbService) {}

  async recordPosting(entries: LedgerEntryInput[]): Promise<void> {
    if (entries.length === 0) {
      throw new Error('Ledger posting must include at least one entry');
    }

    const normalizedEntries: LedgerEntry[] = entries.map((entry) => ({
      ...entry,
      entry_id: entry.entry_id ?? randomUUID(),
      ts: entry.ts ?? new Date().toISOString(),
      metadata: entry.metadata ?? {},
    })) as LedgerEntry[];

    LedgerPostingSchema.parse({ entries: normalizedEntries });

    await this.ledgerDb.runInTransaction(async (tx) => {
      for (const entry of normalizedEntries) {
        await tx.query(
          `
            insert into app_ledger.ledger_entries (
              entry_id,
              run_id,
              account_id,
              account_type,
              direction,
              minor,
              currency,
              ts,
              description,
              idempotency_key,
              metadata
            )
            values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)
            on conflict (idempotency_key) do nothing
          `,
          [
            entry.entry_id,
            entry.run_id ?? null,
            entry.account_id,
            entry.account_type,
            entry.direction,
            entry.minor,
            entry.currency,
            entry.ts,
            entry.description ?? null,
            entry.idempotency_key,
            entry.metadata ?? {},
          ],
        );
      }
    });

    this.logger.log(`Recorded ${normalizedEntries.length} ledger entries for posting`);
  }
}


