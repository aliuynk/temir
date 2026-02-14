import { randomUUID } from 'node:crypto';

import { Injectable, Logger, BadRequestException, ForbiddenException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

import { LedgerService } from './ledger.service';
import { ControlDbService, LedgerDbService } from '../../database';

/**
 * Input for recording a hosting credit top-up.
 */
export interface HostingTopUpInput {
  /** Builder tenant ID */
  builderTenantId: string;
  /** Amount in minor units (cents) */
  amountMinor: number;
  /** Currency code */
  currency: string;
  /** Stripe payment intent ID for audit */
  paymentIntentId?: string;
  /** Additional metadata */
  metadata?: Record<string, unknown>;
}

/**
 * Input for charging hosting credits for a run.
 */
export interface HostingChargeInput {
  /** Run ID */
  runId: string;
  /** Builder tenant ID */
  builderTenantId: string;
  /** Actual platform cost in minor units */
  actualCostMinor: number;
  /** Currency code */
  currency: string;
  /** Helper ID for tracking */
  helperId: string;
  /** Execution duration in ms */
  durationMs?: number;
  /** Resource profile used */
  profile?: string;
  /** Additional metadata */
  metadata?: Record<string, unknown>;
}

/**
 * Hosting balance with reserved credits tracking.
 */
export interface HostingBalance {
  /** Total balance in minor units */
  balanceMinor: number;
  /** Reserved (pending) credits */
  reservedMinor: number;
  /** Available for new runs */
  availableMinor: number;
  /** Currency code */
  currency: string;
  /** Last updated timestamp */
  updatedAt: string;
}

/**
 * HostingCreditsService manages builder hosting credits.
 *
 * Hosting credits are used to pay for platform infrastructure costs
 * when running L2/L3 (native container) helpers. This is separate from:
 * - Tenant balance (buyer's prepaid credits for running helpers)
 * - Publisher earnings (builder's revenue from helper runs)
 *
 * Account naming convention:
 * - hosting:tenant:<builder_tenant_id> - Prepaid hosting credits (liability)
 * - platform_cost_recovery - Recovered infra costs (revenue)
 */
@Injectable()
export class HostingCreditsService {
  private readonly logger = new Logger(HostingCreditsService.name);
  private readonly enforcementEnabled: boolean;
  private readonly minBalanceMinor: number;
  private readonly defaultCostMinor: number;

  constructor(
    private readonly ledger: LedgerService,
    private readonly ledgerDb: LedgerDbService,
    private readonly controlDb: ControlDbService,
    private readonly config: ConfigService,
  ) {
    this.enforcementEnabled = this.config.get('HOSTING_BALANCE_ENFORCEMENT_ENABLED') === 'true';
    this.minBalanceMinor = Number(this.config.get('HOSTING_MIN_BALANCE_MINOR') ?? 100); // $1.00 default
    this.defaultCostMinor = Number(this.config.get('HOSTING_DEFAULT_COST_MINOR') ?? 10); // $0.10 default

    this.logger.log({
      msg: 'HostingCreditsService initialized',
      enforcementEnabled: this.enforcementEnabled,
      minBalanceMinor: this.minBalanceMinor,
      defaultCostMinor: this.defaultCostMinor,
    });
  }

  // ─────────────────────────────────────────────────────────────────────────────
  // Balance Queries
  // ─────────────────────────────────────────────────────────────────────────────

  /**
   * Get the hosting credits balance for a builder tenant.
   */
  async getBalance(builderTenantId: string): Promise<HostingBalance> {
    const accountId = this.getHostingAccountId(builderTenantId);

    // Get ledger balance
    const { balance, currency, lastEntry } = await this.ledger.getAccountBalance(accountId);

    // Get reserved credits (from pending runs)
    const reservedMinor = await this.getReservedCredits(builderTenantId);

    return {
      balanceMinor: balance,
      reservedMinor,
      availableMinor: Math.max(0, balance - reservedMinor),
      currency,
      updatedAt: lastEntry ?? new Date().toISOString(),
    };
  }

  /**
   * Get reserved credits for pending runs.
   */
  private async getReservedCredits(builderTenantId: string): Promise<number> {
    const result = await this.controlDb.query<{ reserved: string }>(
      `
      SELECT COALESCE(SUM(estimated_cost_minor), 0) as reserved
      FROM app_control.runs
      WHERE status IN ('pending', 'running')
        AND builder_tenant_id = $1
        AND estimated_cost_minor > 0
      `,
      [builderTenantId],
    );

    return Number(result.rows[0]?.reserved ?? 0);
  }

  // ─────────────────────────────────────────────────────────────────────────────
  // Balance Validation
  // ─────────────────────────────────────────────────────────────────────────────

  /**
   * Validate that a builder has sufficient hosting credits for a run.
   *
   * @param builderTenantId Builder tenant ID
   * @param estimatedCostMinor Estimated platform cost for the run
   * @throws ForbiddenException if enforcement is enabled and balance is insufficient
   */
  async validateBalance(
    builderTenantId: string,
    estimatedCostMinor: number,
  ): Promise<{ valid: boolean; availableMinor: number; requiredMinor: number }> {
    const balance = await this.getBalance(builderTenantId);
    const requiredMinor = Math.max(estimatedCostMinor, this.minBalanceMinor);

    const result = {
      valid: balance.availableMinor >= requiredMinor,
      availableMinor: balance.availableMinor,
      requiredMinor,
    };

    if (!result.valid && this.enforcementEnabled) {
      this.logger.warn({
        msg: 'Hosting balance insufficient',
        builderTenantId,
        availableMinor: balance.availableMinor,
        requiredMinor,
        estimatedCostMinor,
      });

      throw new ForbiddenException({
        code: 'HOSTING_BALANCE_INSUFFICIENT',
        message: `Insufficient hosting credits. Available: ${balance.availableMinor / 100} ${balance.currency}, Required: ${requiredMinor / 100} ${balance.currency}`,
        availableMinor: balance.availableMinor,
        requiredMinor,
        currency: balance.currency,
      });
    }

    return result;
  }

  /**
   * Check if enforcement is enabled.
   */
  isEnforcementEnabled(): boolean {
    return this.enforcementEnabled;
  }

  // ─────────────────────────────────────────────────────────────────────────────
  // Ledger Operations
  // ─────────────────────────────────────────────────────────────────────────────

  /**
   * Record a hosting credits top-up (from Stripe payment).
   *
   * Creates ledger entries:
   * - Debit: asset:cash:stripe (cash received)
   * - Credit: hosting:tenant:<id> (prepaid hosting credits)
   */
  async recordTopUp(input: HostingTopUpInput): Promise<string> {
    const { builderTenantId, amountMinor, currency, paymentIntentId, metadata = {} } = input;

    if (amountMinor <= 0) {
      throw new BadRequestException('Top-up amount must be positive');
    }

    const topUpId = randomUUID();
    const accountId = this.getHostingAccountId(builderTenantId);

    const entries = [
      {
        run_id: undefined,
        account_id: 'asset:cash:stripe',
        account_type: 'asset' as const,
        direction: 'debit' as const,
        minor: amountMinor,
        currency,
        description: `Hosting credits top-up for ${builderTenantId}`,
        idempotency_key: paymentIntentId
          ? `hosting_topup:${paymentIntentId}`
          : `hosting_topup:${topUpId}`,
        metadata: {
          ...metadata,
          topup_id: topUpId,
          builder_tenant_id: builderTenantId,
          payment_intent_id: paymentIntentId,
          type: 'hosting_topup',
        },
      },
      {
        run_id: undefined,
        account_id: accountId,
        account_type: 'liability' as const,
        direction: 'credit' as const,
        minor: amountMinor,
        currency,
        description: `Hosting credits top-up`,
        idempotency_key: paymentIntentId
          ? `hosting_topup:${paymentIntentId}:credit`
          : `hosting_topup:${topUpId}:credit`,
        metadata: {
          ...metadata,
          topup_id: topUpId,
          builder_tenant_id: builderTenantId,
          payment_intent_id: paymentIntentId,
          type: 'hosting_topup',
        },
      },
    ];

    await this.ledger.recordPosting(entries);

    this.logger.log({
      msg: 'Hosting credits top-up recorded',
      builderTenantId,
      amountMinor,
      currency,
      topUpId,
    });

    return topUpId;
  }

  /**
   * Charge hosting credits for a completed run.
   *
   * Creates ledger entries:
   * - Debit: hosting:tenant:<builder_id> (consume prepaid credits)
   * - Credit: platform_cost_recovery (recovered infra costs)
   */
  async chargeHostingCost(input: HostingChargeInput): Promise<void> {
    const {
      runId,
      builderTenantId,
      actualCostMinor,
      currency,
      helperId,
      durationMs,
      profile,
      metadata = {},
    } = input;

    if (actualCostMinor <= 0) {
      this.logger.debug({
        msg: 'Skipping hosting charge (zero cost)',
        runId,
        builderTenantId,
      });
      return;
    }

    const accountId = this.getHostingAccountId(builderTenantId);

    const entries = [
      {
        run_id: runId,
        account_id: accountId,
        account_type: 'liability' as const,
        direction: 'debit' as const,
        minor: actualCostMinor,
        currency,
        description: `Hosting cost for run ${runId}`,
        idempotency_key: `hosting_charge:${runId}:debit`,
        metadata: {
          ...metadata,
          helper_id: helperId,
          duration_ms: durationMs,
          profile,
          type: 'hosting_charge',
        },
      },
      {
        run_id: runId,
        account_id: 'platform_cost_recovery',
        account_type: 'revenue' as const,
        direction: 'credit' as const,
        minor: actualCostMinor,
        currency,
        description: `Platform cost recovery for run ${runId}`,
        idempotency_key: `hosting_charge:${runId}:credit`,
        metadata: {
          ...metadata,
          helper_id: helperId,
          builder_tenant_id: builderTenantId,
          duration_ms: durationMs,
          profile,
          type: 'hosting_charge',
        },
      },
    ];

    await this.ledger.recordPosting(entries);

    this.logger.log({
      msg: 'Hosting cost charged',
      runId,
      builderTenantId,
      actualCostMinor,
      currency,
      helperId,
    });
  }

  /**
   * Get hosting usage history for a builder tenant.
   */
  async getUsageHistory(
    builderTenantId: string,
    limit: number = 50,
  ): Promise<
    Array<{
      runId: string | null;
      costMinor: number;
      currency: string;
      helperId: string | null;
      profile: string | null;
      durationMs: number | null;
      timestamp: string;
    }>
  > {
    const accountId = this.getHostingAccountId(builderTenantId);

    const result = await this.ledgerDb.query<{
      run_id: string | null;
      minor: string;
      currency: string;
      ts: string;
      metadata: Record<string, unknown>;
    }>(
      `
      SELECT run_id, minor, currency, ts, metadata
      FROM app_ledger.ledger_entries
      WHERE account_id = $1
        AND direction = 'debit'
        AND metadata->>'type' = 'hosting_charge'
      ORDER BY ts DESC
      LIMIT $2
      `,
      [accountId, limit],
    );

    return result.rows.map((row) => ({
      runId: row.run_id,
      costMinor: Number(row.minor),
      currency: row.currency,
      helperId: (row.metadata?.helper_id as string) ?? null,
      profile: (row.metadata?.profile as string) ?? null,
      durationMs: (row.metadata?.duration_ms as number) ?? null,
      timestamp: row.ts,
    }));
  }

  /**
   * Get total hosting spend for a period.
   */
  async getTotalSpendForPeriod(
    builderTenantId: string,
    startDate: Date,
    endDate: Date,
  ): Promise<{ totalMinor: number; currency: string }> {
    const accountId = this.getHostingAccountId(builderTenantId);

    const result = await this.ledgerDb.query<{
      total: string;
      currency: string;
    }>(
      `
      SELECT 
        COALESCE(SUM(minor), 0) as total,
        COALESCE(MAX(currency), 'USD') as currency
      FROM app_ledger.ledger_entries
      WHERE account_id = $1
        AND direction = 'debit'
        AND ts >= $2
        AND ts < $3
      `,
      [accountId, startDate.toISOString(), endDate.toISOString()],
    );

    return {
      totalMinor: Number(result.rows[0]?.total ?? 0),
      currency: result.rows[0]?.currency ?? 'USD',
    };
  }

  // ─────────────────────────────────────────────────────────────────────────────
  // Helpers
  // ─────────────────────────────────────────────────────────────────────────────

  /**
   * Generate the hosting account ID for a builder tenant.
   */
  private getHostingAccountId(builderTenantId: string): string {
    return `hosting:tenant:${builderTenantId}`;
  }

  /**
   * Get the default estimated cost for a run.
   */
  getDefaultEstimatedCost(): number {
    return this.defaultCostMinor;
  }

  /**
   * Get minimum required balance.
   */
  getMinimumBalance(): number {
    return this.minBalanceMinor;
  }
}
