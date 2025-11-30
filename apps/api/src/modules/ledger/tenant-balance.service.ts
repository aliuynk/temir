import { Injectable, Logger } from '@nestjs/common';

import { LedgerDbService } from '../../database';

/**
 * TenantBalanceService provides read access to a tenant's usage balance
 * using the double-entry ledger in app_ledger.
 *
 * Conceptually, we treat a tenant's balance as a derived value from all
 * ledger entries for accounts that represent tenant receivables/credits.
 *
 * For v1 we use a single account id schema: `receivables:tenant:<tenantId>`.
 * The balance is computed as:
 *   sum(debits) - sum(credits)
 *
 * Positive balance means the tenant has prepaid usage capacity. Negative
 * balances should be prevented by policy (no credit model).
 */
@Injectable()
export class TenantBalanceService {
  private readonly logger = new Logger(TenantBalanceService.name);

  constructor(private readonly ledgerDb: LedgerDbService) { }

  async getBalanceMinor(tenantId: string): Promise<number> {
    const accountId = `receivables:tenant:${tenantId}`;

    const result = await this.ledgerDb.query<{ balance: string | null }>(
      `
        select coalesce(
          sum(
            case direction
              when 'debit' then minor
              when 'credit' then -minor
              else 0
            end
          ),
          0
        ) as balance
        from app_ledger.ledger_entries
        where account_id = $1
      `,
      [accountId],
    );

    const row = result.rows[0];
    if (!row || row.balance === null) {
      return 0;
    }

    const balanceMinor = Number(row.balance);
    if (Number.isNaN(balanceMinor)) {
      this.logger.warn(
        { tenantId, rawBalance: row.balance },
        'Tenant balance query returned non-numeric value; defaulting to 0',
      );
      return 0;
    }

    return balanceMinor;
  }
}

