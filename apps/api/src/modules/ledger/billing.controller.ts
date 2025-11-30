import {
  Controller,
  ForbiddenException,
  Get,
  Query,
  UseGuards,
} from '@nestjs/common';

import { ClerkAuthGuard } from '../auth/clerk-auth.guard';
import {
  TenantGuard,
  TenantContext,
  TenantParam,
  type TenantContextPayload,
} from '../tenant';
import { TenantBalanceService } from './tenant-balance.service';
import { LedgerDbService } from '../../database';

// ============================================================================
// Types
// ============================================================================

interface TenantBalanceResponse {
  tenantId: string;
  balanceMinor: number;
  currency: string;
  lastUpdated: string;
}

interface UsageHistoryParams {
  tenantId: string;
  startDate?: string;
  endDate?: string;
  limit?: string;
  offset?: string;
}

interface UsageEntry {
  entryId: string;
  runId: string | null;
  description: string | null;
  amountMinor: number;
  direction: 'credit' | 'debit';
  currency: string;
  createdAt: string;
}

interface UsageHistoryResponse {
  entries: UsageEntry[];
  total: number;
  limit: number;
  offset: number;
  hasMore: boolean;
  summary: {
    totalCredits: number;
    totalDebits: number;
    netChange: number;
    currency: string;
  };
}

interface UsageSummaryResponse {
  tenantId: string;
  period: {
    startDate: string;
    endDate: string;
  };
  totalSpendMinor: number;
  totalCreditsMinor: number;
  runCount: number;
  currency: string;
  dailyUsage: Array<{
    date: string;
    spendMinor: number;
    runCount: number;
  }>;
  byHelper: Array<{
    helperId: string;
    helperName?: string;
    spendMinor: number;
    runCount: number;
  }>;
}

/**
 * BillingController provides billing and usage endpoints for tenants.
 *
 * All endpoints are tenant-scoped and require authentication.
 */
@Controller('billing')
@UseGuards(ClerkAuthGuard, TenantGuard)
export class BillingController {
  constructor(
    private readonly balanceService: TenantBalanceService,
    private readonly ledgerDb: LedgerDbService,
  ) {}

  /**
   * Get the current balance for the tenant.
   */
  @Get('balance')
  @TenantParam('tenantId')
  async getBalance(
    @Query('tenantId') tenantId: string,
    @TenantContext() ctx: TenantContextPayload,
  ): Promise<TenantBalanceResponse> {
    if (tenantId !== ctx.tenantId) {
      throw new ForbiddenException('Tenant mismatch');
    }

    const balanceMinor = await this.balanceService.getBalanceMinor(tenantId);

    return {
      tenantId,
      balanceMinor,
      currency: 'USD',
      lastUpdated: new Date().toISOString(),
    };
  }

  /**
   * Get usage history for the tenant (ledger entries).
   */
  @Get('usage/history')
  @TenantParam('tenantId')
  async getUsageHistory(
    @Query() query: UsageHistoryParams,
    @TenantContext() ctx: TenantContextPayload,
  ): Promise<UsageHistoryResponse> {
    if (query.tenantId !== ctx.tenantId) {
      throw new ForbiddenException('Tenant mismatch');
    }

    const limit = query.limit ? parseInt(query.limit, 10) : 50;
    const offset = query.offset ? parseInt(query.offset, 10) : 0;

    const accountIds = [
      `balance:tenant:${query.tenantId}`,
      `receivables:tenant:${query.tenantId}`,
    ];

    // Build date filters
    let dateFilter = '';
    const params: (string | string[] | number)[] = [accountIds];
    let paramIndex = 2;

    if (query.startDate) {
      dateFilter += ` AND ts >= $${paramIndex}`;
      params.push(query.startDate);
      paramIndex++;
    }
    if (query.endDate) {
      dateFilter += ` AND ts <= $${paramIndex}`;
      params.push(query.endDate);
      paramIndex++;
    }

    // Get total count
    const countResult = await this.ledgerDb.query<{ count: string }>(
      `
        SELECT COUNT(*) as count
        FROM app_ledger.ledger_entries
        WHERE account_id = ANY($1::text[])
        ${dateFilter}
      `,
      params,
    );
    const total = parseInt(countResult.rows[0]?.count ?? '0', 10);

    // Get paginated entries
    const entriesResult = await this.ledgerDb.query<{
      entry_id: string;
      run_id: string | null;
      description: string | null;
      minor: string;
      direction: 'credit' | 'debit';
      currency: string;
      ts: string;
    }>(
      `
        SELECT entry_id, run_id, description, minor, direction, currency, ts
        FROM app_ledger.ledger_entries
        WHERE account_id = ANY($1::text[])
        ${dateFilter}
        ORDER BY ts DESC
        LIMIT $${paramIndex} OFFSET $${paramIndex + 1}
      `,
      [...params, limit, offset],
    );

    const entries: UsageEntry[] = entriesResult.rows.map((row) => ({
      entryId: row.entry_id,
      runId: row.run_id,
      description: row.description,
      amountMinor: parseInt(row.minor, 10),
      direction: row.direction,
      currency: row.currency,
      createdAt: row.ts,
    }));

    // Calculate summary
    const summaryResult = await this.ledgerDb.query<{
      total_credits: string;
      total_debits: string;
    }>(
      `
        SELECT
          COALESCE(SUM(CASE WHEN direction = 'credit' THEN minor ELSE 0 END), 0) as total_credits,
          COALESCE(SUM(CASE WHEN direction = 'debit' THEN minor ELSE 0 END), 0) as total_debits
        FROM app_ledger.ledger_entries
        WHERE account_id = ANY($1::text[])
        ${dateFilter}
      `,
      params,
    );

    const totalCredits = parseInt(summaryResult.rows[0]?.total_credits ?? '0', 10);
    const totalDebits = parseInt(summaryResult.rows[0]?.total_debits ?? '0', 10);

    return {
      entries,
      total,
      limit,
      offset,
      hasMore: offset + entries.length < total,
      summary: {
        totalCredits,
        totalDebits,
        netChange: totalCredits - totalDebits,
        currency: 'USD',
      },
    };
  }

  /**
   * Get usage summary with daily breakdown and helper breakdown.
   */
  @Get('usage/summary')
  @TenantParam('tenantId')
  async getUsageSummary(
    @Query() query: { tenantId: string; startDate?: string; endDate?: string },
    @TenantContext() ctx: TenantContextPayload,
  ): Promise<UsageSummaryResponse> {
    if (query.tenantId !== ctx.tenantId) {
      throw new ForbiddenException('Tenant mismatch');
    }

    const now = new Date();
    const startDate = query.startDate
      ? new Date(query.startDate)
      : new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000);
    const endDate = query.endDate ? new Date(query.endDate) : now;

    const accountIds = [
      `balance:tenant:${query.tenantId}`,
      `receivables:tenant:${query.tenantId}`,
    ];

    // Get totals
    const totalsResult = await this.ledgerDb.query<{
      total_spend: string;
      total_credits: string;
      run_count: string;
    }>(
      `
        SELECT
          COALESCE(SUM(CASE WHEN direction = 'debit' THEN minor ELSE 0 END), 0) as total_spend,
          COALESCE(SUM(CASE WHEN direction = 'credit' THEN minor ELSE 0 END), 0) as total_credits,
          COUNT(DISTINCT run_id) as run_count
        FROM app_ledger.ledger_entries
        WHERE account_id = ANY($1::text[])
          AND ts >= $2
          AND ts <= $3
      `,
      [accountIds, startDate.toISOString(), endDate.toISOString()],
    );

    // Get daily breakdown
    const dailyResult = await this.ledgerDb.query<{
      date: string;
      spend: string;
      runs: string;
    }>(
      `
        SELECT
          DATE(ts) as date,
          COALESCE(SUM(CASE WHEN direction = 'debit' THEN minor ELSE 0 END), 0) as spend,
          COUNT(DISTINCT run_id) as runs
        FROM app_ledger.ledger_entries
        WHERE account_id = ANY($1::text[])
          AND ts >= $2
          AND ts <= $3
        GROUP BY DATE(ts)
        ORDER BY DATE(ts) ASC
      `,
      [accountIds, startDate.toISOString(), endDate.toISOString()],
    );

    // Get per-helper breakdown (from runs table via run_id join)
    const helperResult = await this.ledgerDb.query<{
      helper_id: string;
      spend: string;
      runs: string;
    }>(
      `
        SELECT
          r.helper_id,
          COALESCE(SUM(CASE WHEN le.direction = 'debit' THEN le.minor ELSE 0 END), 0) as spend,
          COUNT(DISTINCT le.run_id) as runs
        FROM app_ledger.ledger_entries le
        INNER JOIN app_control.runs r ON le.run_id = r.run_id
        WHERE le.account_id = ANY($1::text[])
          AND le.ts >= $2
          AND le.ts <= $3
          AND le.run_id IS NOT NULL
        GROUP BY r.helper_id
        ORDER BY spend DESC
        LIMIT 10
      `,
      [accountIds, startDate.toISOString(), endDate.toISOString()],
    );

    return {
      tenantId: query.tenantId,
      period: {
        startDate: startDate.toISOString(),
        endDate: endDate.toISOString(),
      },
      totalSpendMinor: parseInt(totalsResult.rows[0]?.total_spend ?? '0', 10),
      totalCreditsMinor: parseInt(totalsResult.rows[0]?.total_credits ?? '0', 10),
      runCount: parseInt(totalsResult.rows[0]?.run_count ?? '0', 10),
      currency: 'USD',
      dailyUsage: dailyResult.rows.map((row) => ({
        date: String(row.date),
        spendMinor: parseInt(row.spend, 10),
        runCount: parseInt(row.runs, 10),
      })),
      byHelper: helperResult.rows.map((row) => ({
        helperId: row.helper_id,
        spendMinor: parseInt(row.spend, 10),
        runCount: parseInt(row.runs, 10),
      })),
    };
  }
}

