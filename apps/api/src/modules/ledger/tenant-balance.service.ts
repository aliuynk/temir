import { Injectable, Logger } from '@nestjs/common';

import { LedgerDbService } from '../../database';

/**
 * TenantBalanceService provides read access to a tenant's prepaid usage balance
 * using the double-entry ledger in app_ledger.
 *
 * Canonical account id: `balance:tenant:<tenantId>`
 * Legacy alias (pre-migration): `receivables:tenant:<tenantId>`
 *
 * The balance is computed as:
 *   sum(debits) - sum(credits)
 *
 * Positive balance means the tenant has prepaid usage capacity. Negative
 * balances should be prevented by policy (no credit model).
 */
@Injectable()
export class TenantBalanceService {
  private readonly logger = new Logger(TenantBalanceService.name);
  private readonly useMaterializedView =
    process.env.TENANT_BALANCE_USE_MATVIEW === 'true';

  constructor(private readonly ledgerDb: LedgerDbService) { }

  async getBalanceMinor(tenantId: string): Promise<number> {
    const accountIds = [
      `balance:tenant:${tenantId}`,
      `receivables:tenant:${tenantId}`, // legacy alias to support older rows
    ];

    if (this.useMaterializedView) {
      const balance = await this.getFromMaterializedView(accountIds, tenantId);
      if (balance !== null) {
        return balance;
      }
      this.logger.warn(
        { tenantId },
        'Falling back to live ledger_entries scan for tenant balance',
      );
    }

    const result = await this.ledgerDb.query<{ balance: string | null }>(
      `
        select coalesce(
          sum(
            case
              when account_type in ('liability','revenue','equity') then
                case direction when 'credit' then minor when 'debit' then -minor else 0 end
              else
                case direction when 'debit' then minor when 'credit' then -minor else 0 end
            end
          ),
          0
        ) as balance
        from app_ledger.ledger_entries
        where account_id = any($1::text[])
      `,
      [accountIds],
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

  private async getFromMaterializedView(
    accountIds: string[],
    tenantId: string,
  ): Promise<number | null> {
    try {
      const result = await this.ledgerDb.query<{ balance: string | null }>(
        `
          select coalesce(sum(balance_minor), 0) as balance
          from app_ledger.ledger_account_balances
          where account_id = any($1::text[])
        `,
        [accountIds],
      );
      const row = result.rows[0];
      if (!row || row.balance === null) {
        return 0;
      }

      const balanceMinor = Number(row.balance);
      if (Number.isNaN(balanceMinor)) {
        this.logger.warn(
          { tenantId, rawBalance: row.balance },
          'Tenant balance matview query returned non-numeric value; defaulting to null',
        );
        return null;
      }

      return balanceMinor;
    } catch (error) {
      this.logger.warn(
        { tenantId, error },
        'Failed to read tenant balance from materialized view',
      );
      return null;
    }
  }
}
