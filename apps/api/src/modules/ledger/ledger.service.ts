import { randomUUID } from 'node:crypto';

import type { LedgerEntry } from '@ac/schemas';
import { LedgerPostingSchema } from '@ac/schemas';
import { Injectable, Logger } from '@nestjs/common';

import { LedgerDbService } from '../../database';

type LedgerEntryInput = Omit<LedgerEntry, 'entry_id' | 'ts'> & {
  entry_id?: string;
  ts?: string;
};

/**
 * LedgerService is the only entry point for writing to app_ledger from the API.
 *
 * Intentional constraints:
 * - All ledger writes go through explicit SQL (no ORM, no query builder).
 * - Schema and invariants are defined by Flyway migrations and @ac/schemas.
 */
@Injectable()
export class LedgerService {
  private readonly logger = new Logger(LedgerService.name);

  constructor(private readonly ledgerDb: LedgerDbService) { }

  async recordPosting(entries: LedgerEntryInput[]): Promise<void> {
    this.logger.log(`Starting recordPosting with ${entries.length} entries`);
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

    await this.ensureAccounts(
      normalizedEntries.map((entry) => ({
        accountId: entry.account_id,
        accountType: entry.account_type,
      })),
    );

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

  private async ensureAccounts(
    accounts: { accountId: string; accountType: LedgerEntry['account_type'] }[],
  ) {
    const unique = new Map<string, LedgerEntry['account_type']>();
    accounts.forEach((acct) => {
      if (!unique.has(acct.accountId)) {
        unique.set(acct.accountId, acct.accountType);
      }
    });

    for (const [accountId, accountType] of unique.entries()) {
      await this.ledgerDb.query(
        `
          insert into app_ledger.ledger_accounts (account_id, type)
          values ($1, $2)
          on conflict (account_id) do nothing
        `,
        [accountId, accountType],
      );
    }
  }
}
