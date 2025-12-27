import { randomUUID } from 'node:crypto';

import { Injectable, Logger } from '@nestjs/common';
import type { LedgerEntry } from '@temir/schemas';
import { LedgerPostingSchema } from '@temir/schemas';

import type { LedgerDbService } from '../../database';

type LedgerEntryInput = Omit<LedgerEntry, 'entry_id' | 'ts'> & {
  entry_id?: string;
  ts?: string;
};

/**
 * Input for recording a refund in the ledger.
 */
export interface RefundInput {
  /** The run ID being refunded */
  runId: string;
  /** The tenant receiving the refund */
  tenantId: string;
  /** Amount to refund in minor units (cents) */
  refundMinor: number;
  /** Currency code (e.g., 'USD') */
  currency: string;
  /** Human-readable reason for the refund */
  reason: string;
  /** Type of refund for categorization */
  refundType: 'technical_failure' | 'timeout' | 'business_error' | 'manual' | 'policy_violation';
  /** Optional reference to original payment for audit trail */
  originalPostingKey?: string;
  /** Optional additional metadata */
  metadata?: Record<string, unknown>;
}

/**
 * LedgerService is the only entry point for writing to app_ledger from the API.
 *
 * Intentional constraints:
 * - All ledger writes go through explicit SQL (no ORM, no query builder).
 * - Schema and invariants are defined by Flyway migrations and @temir/schemas.
 */
@Injectable()
export class LedgerService {
  private readonly logger = new Logger(LedgerService.name);

  constructor(private readonly ledgerDb: LedgerDbService) {}

  async listEntries(params: {
    runId?: string;
    idempotencyKeyPrefix?: string;
  }): Promise<LedgerEntryInput[]> {
    const conditions: string[] = [];
    const values: any[] = [];

    if (params.runId) {
      values.push(params.runId);
      conditions.push(`run_id = $${values.length}`);
    }

    if (params.idempotencyKeyPrefix) {
      values.push(`${params.idempotencyKeyPrefix}%`);
      conditions.push(`idempotency_key like $${values.length}`);
    }

    if (conditions.length === 0) {
      throw new Error('listEntries requires at least one filter (runId or idempotencyKeyPrefix)');
    }

    const result = await this.ledgerDb.query<{
      run_id: string | null;
      account_id: string;
      account_type: string;
      direction: string;
      minor: string;
      currency: string;
      description: string | null;
      idempotency_key: string;
      metadata: Record<string, unknown> | null;
    }>(
      `
      SELECT
        run_id,
        account_id,
        account_type,
        direction,
        minor,
        currency,
        description,
        idempotency_key,
        metadata
      FROM app_ledger.ledger_entries
      WHERE ${conditions.join(' AND ')}
      ORDER BY ts ASC
      `,
      values,
    );

    return result.rows.map((row) => ({
      run_id: row.run_id ?? undefined,
      account_id: row.account_id,
      account_type: row.account_type as LedgerEntry['account_type'],
      direction: row.direction as LedgerEntry['direction'],
      minor: Number(row.minor),
      currency: row.currency,
      description: row.description ?? undefined,
      idempotency_key: row.idempotency_key,
      metadata: row.metadata ?? {},
    }));
  }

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

  /**
   * Record a refund in the ledger.
   *
   * Creates a balanced double-entry posting that:
   * 1. Credits the tenant balance (returning funds)
   * 2. Debits the refunds contra-revenue account
   *
   * This method is idempotent via the idempotency_key.
   *
   * @param input Refund details including amount, reason, and metadata
   * @returns The generated refund posting ID for reference
   */
  async recordRefund(input: RefundInput): Promise<string> {
    const {
      runId,
      tenantId,
      refundMinor,
      currency,
      reason,
      refundType,
      originalPostingKey,
      metadata = {},
    } = input;

    if (refundMinor <= 0) {
      throw new Error('Refund amount must be positive');
    }

    const refundId = randomUUID();
    const timestamp = new Date().toISOString();
    const tenantAccount = `balance:tenant:${tenantId}`;

    // Build metadata with audit trail
    const refundMetadata = {
      ...metadata,
      refund_type: refundType,
      reason,
      original_posting_key: originalPostingKey,
      refund_id: refundId,
    };

    const entries: LedgerEntryInput[] = [
      {
        // Credit tenant balance (return funds to tenant)
        run_id: runId,
        account_id: tenantAccount,
        account_type: 'liability',
        direction: 'credit',
        minor: refundMinor,
        currency,
        description: `Refund: ${reason}`,
        idempotency_key: `${runId}:refund:${refundId}:tenant`,
        metadata: refundMetadata,
      },
      {
        // Debit refunds contra-revenue account
        run_id: runId,
        account_id: 'refunds',
        account_type: 'contra',
        direction: 'debit',
        minor: refundMinor,
        currency,
        description: `Refund: ${reason}`,
        idempotency_key: `${runId}:refund:${refundId}:contra`,
        metadata: refundMetadata,
      },
    ];

    this.logger.log({
      msg: 'Recording refund',
      runId,
      tenantId,
      refundMinor,
      currency,
      refundType,
      reason,
    });

    await this.recordPosting(entries);

    this.logger.log({
      msg: 'Refund recorded successfully',
      runId,
      refundId,
      refundMinor,
    });

    return refundId;
  }

  /**
   * Get the current balance for an account.
   *
   * Calculates balance as sum of credits minus debits.
   * For liability accounts (tenant balances), a positive balance means
   * the tenant has available credits.
   */
  async getAccountBalance(accountId: string): Promise<{
    balance: number;
    currency: string;
    lastEntry: string | null;
  }> {
    const result = await this.ledgerDb.query<{
      balance: string;
      currency: string;
      last_ts: string | null;
    }>(
      `
      SELECT
        COALESCE(SUM(
          CASE
            WHEN direction = 'credit' THEN minor
            WHEN direction = 'debit' THEN -minor
            ELSE 0
          END
        ), 0) as balance,
        COALESCE(MAX(currency), 'USD') as currency,
        MAX(ts) as last_ts
      FROM app_ledger.ledger_entries
      WHERE account_id = $1
      `,
      [accountId],
    );

    return {
      balance: Number(result.rows[0]?.balance ?? 0),
      currency: result.rows[0]?.currency ?? 'USD',
      lastEntry: result.rows[0]?.last_ts ?? null,
    };
  }

  /**
   * Get refund history for a specific run.
   */
  async getRefundsForRun(runId: string): Promise<
    Array<{
      refundId: string;
      amount: number;
      currency: string;
      reason: string;
      refundType: string;
      timestamp: string;
    }>
  > {
    const result = await this.ledgerDb.query<{
      minor: string;
      currency: string;
      description: string;
      ts: string;
      metadata: Record<string, unknown>;
    }>(
      `
      SELECT minor, currency, description, ts, metadata
      FROM app_ledger.ledger_entries
      WHERE run_id = $1
        AND account_id = 'refunds'
        AND direction = 'debit'
      ORDER BY ts DESC
      `,
      [runId],
    );

    return result.rows.map((row) => ({
      refundId: (row.metadata?.refund_id as string) ?? 'unknown',
      amount: Number(row.minor),
      currency: row.currency,
      reason: (row.metadata?.reason as string) ?? row.description ?? 'Unknown',
      refundType: (row.metadata?.refund_type as string) ?? 'manual',
      timestamp: row.ts,
    }));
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

  // ─────────────────────────────────────────────────────────────────────────────
  // Analytics Queries
  // ─────────────────────────────────────────────────────────────────────────────

  /**
   * Get total credits for an account within a date range.
   * Used for period-over-period comparisons.
   */
  async getAccountTotalForPeriod(
    accountId: string,
    startDate: Date,
    endDate: Date,
  ): Promise<number> {
    const result = await this.ledgerDb.query<{ total: string }>(
      `
        select coalesce(sum(
          case 
            when direction = 'credit' then minor
            when direction = 'debit' then -minor
            else 0
          end
        ), 0) as total
        from app_ledger.ledger_entries
        where account_id = $1
          and ts >= $2
          and ts < $3
      `,
      [accountId, startDate.toISOString(), endDate.toISOString()],
    );

    return Number(result.rows[0]?.total ?? 0);
  }

  /**
   * Get earnings breakdown by helper for a publisher account.
   * Groups ledger entries by helper_id from metadata.
   */
  async getPublisherEarningsByHelper(publisherId: string): Promise<
    Array<{
      helperId: string;
      helperName: string | null;
      totalMinor: number;
      count: number;
      currency: string;
    }>
  > {
    const result = await this.ledgerDb.query<{
      helper_id: string;
      total_minor: string;
      entry_count: string;
      currency: string;
    }>(
      `
        select 
          coalesce(metadata->>'helperId', 'unknown') as helper_id,
          sum(
            case 
              when direction = 'credit' then minor
              when direction = 'debit' then -minor
              else 0
            end
          ) as total_minor,
          count(*) as entry_count,
          currency
        from app_ledger.ledger_entries
        where account_id = $1
          and direction = 'credit'
        group by coalesce(metadata->>'helperId', 'unknown'), currency
        order by total_minor desc
        limit 10
      `,
      [publisherId],
    );

    return result.rows.map((row) => ({
      helperId: row.helper_id,
      helperName: null, // Would need to join with helpers table
      totalMinor: Number(row.total_minor),
      count: Number(row.entry_count),
      currency: row.currency,
    }));
  }

  /**
   * Get recent ledger entries for an account.
   */
  async getRecentEntries(
    accountId: string,
    limit: number = 20,
  ): Promise<
    Array<{
      entryId: string;
      runId: string | null;
      direction: 'debit' | 'credit';
      minor: number;
      currency: string;
      description: string | null;
      ts: string;
      metadata: Record<string, unknown>;
    }>
  > {
    const result = await this.ledgerDb.query<{
      entry_id: string;
      run_id: string | null;
      direction: string;
      minor: string;
      currency: string;
      description: string | null;
      ts: string;
      metadata: Record<string, unknown>;
    }>(
      `
        select 
          entry_id,
          run_id,
          direction,
          minor,
          currency,
          description,
          ts,
          metadata
        from app_ledger.ledger_entries
        where account_id = $1
        order by ts desc
        limit $2
      `,
      [accountId, limit],
    );

    return result.rows.map((row) => ({
      entryId: row.entry_id,
      runId: row.run_id,
      direction: row.direction as 'debit' | 'credit',
      minor: Number(row.minor),
      currency: row.currency,
      description: row.description,
      ts: row.ts,
      metadata: row.metadata ?? {},
    }));
  }
}
