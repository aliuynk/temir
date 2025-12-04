import {
  Body,
  Controller,
  Get,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import { IsInt, IsString, Min, Max, IsOptional } from 'class-validator';

import { ClerkAuthGuard } from '../auth/clerk-auth.guard';
import {
  TenantGuard,
  TenantContext,
  TenantParam,
  RequiresTenantAction,
  type TenantContextPayload,
} from '../tenant';
import { HostingCreditsService, type HostingBalance } from '../ledger/hosting-credits.service';
import { PaymentsService } from './payments.service';

// ============================================================================
// DTOs
// ============================================================================

/**
 * Predefined hosting credit packages for builders.
 */
export interface HostingCreditPackage {
  id: string;
  name: string;
  amountMinor: number;
  currency: string;
  bonusPercent: number;
  estimatedRuns: number; // Estimated runs for container_small
  popular?: boolean;
}

/**
 * Request to create a hosting credits checkout session.
 */
export class CreateHostingCheckoutDto {
  @IsString()
  tenantId!: string;

  @IsInt()
  @Min(500) // Minimum $5
  @Max(100000000) // Max $1M
  amountMinor!: number;

  @IsString()
  successUrl!: string;

  @IsString()
  cancelUrl!: string;

  @IsOptional()
  @IsString()
  packageId?: string;
}

/**
 * Response for hosting credits checkout.
 */
export interface CreateHostingCheckoutResponse {
  sessionId: string;
  url: string;
  expiresAt: string;
}

/**
 * Response for hosting credits balance.
 */
export interface HostingBalanceResponse {
  tenantId: string;
  balanceMinor: number;
  reservedMinor: number;
  availableMinor: number;
  currency: string;
  lastUpdated: string;
  // Context
  estimatedRuns: number;
  minimumRequired: number;
  enforcementEnabled: boolean;
}

/**
 * Response for hosting usage history.
 */
export interface HostingUsageResponse {
  tenantId: string;
  entries: Array<{
    runId: string | null;
    costMinor: number;
    currency: string;
    helperId: string | null;
    profile: string | null;
    durationMs: number | null;
    timestamp: string;
  }>;
  totalSpendMinor: number;
  currency: string;
}

/**
 * Response for available packages.
 */
export interface HostingPackagesResponse {
  packages: HostingCreditPackage[];
  currency: string;
  minimumAmountMinor: number;
  maximumAmountMinor: number;
}

// ============================================================================
// Controller
// ============================================================================

/**
 * HostingCreditsController handles builder hosting credit operations.
 *
 * Hosting credits are used to pay for platform infrastructure costs
 * when running L2/L3 (native container) helpers.
 *
 * Endpoints:
 * - GET  /hosting/balance     - Get current hosting credits balance
 * - GET  /hosting/packages    - Get available hosting credit packages
 * - GET  /hosting/usage       - Get hosting usage history
 * - POST /hosting/checkout    - Create Stripe checkout for hosting credits
 */
@Controller('hosting')
@UseGuards(ClerkAuthGuard, TenantGuard)
export class HostingCreditsController {
  /**
   * Predefined hosting credit packages.
   * Pricing assumes container_small at $0.001/sec = $0.06/min.
   * A 60s job costs ~$0.06, so $10 gives ~166 runs.
   */
  private readonly packages: HostingCreditPackage[] = [
    {
      id: 'starter',
      name: 'Starter',
      amountMinor: 500, // $5
      currency: 'USD',
      bonusPercent: 0,
      estimatedRuns: 83, // ~83 container_small runs
    },
    {
      id: 'basic',
      name: 'Basic',
      amountMinor: 1000, // $10
      currency: 'USD',
      bonusPercent: 0,
      estimatedRuns: 166,
    },
    {
      id: 'standard',
      name: 'Standard',
      amountMinor: 2500, // $25
      currency: 'USD',
      bonusPercent: 5,
      estimatedRuns: 436, // includes 5% bonus
      popular: true,
    },
    {
      id: 'professional',
      name: 'Professional',
      amountMinor: 5000, // $50
      currency: 'USD',
      bonusPercent: 10,
      estimatedRuns: 916, // includes 10% bonus
    },
    {
      id: 'business',
      name: 'Business',
      amountMinor: 10000, // $100
      currency: 'USD',
      bonusPercent: 15,
      estimatedRuns: 1916, // includes 15% bonus
    },
    {
      id: 'enterprise',
      name: 'Enterprise',
      amountMinor: 25000, // $250
      currency: 'USD',
      bonusPercent: 20,
      estimatedRuns: 5000, // includes 20% bonus
    },
  ];

  constructor(
    private readonly payments: PaymentsService,
    private readonly hostingCredits: HostingCreditsService,
  ) {}

  /**
   * Get current hosting credits balance for the builder tenant.
   */
  @Get('balance')
  @TenantParam('tenantId')
  async getBalance(
    @Query('tenantId') _tenantId: string,
    @TenantContext() ctx: TenantContextPayload,
  ): Promise<HostingBalanceResponse> {
    const balance = await this.hostingCredits.getBalance(ctx.tenantId);

    // Estimate runs based on container_small profile ($0.06 per 60s run)
    const avgCostPerRun = 6; // $0.06 in cents
    const estimatedRuns = avgCostPerRun > 0
      ? Math.floor(balance.availableMinor / avgCostPerRun)
      : 0;

    return {
      tenantId: ctx.tenantId,
      balanceMinor: balance.balanceMinor,
      reservedMinor: balance.reservedMinor,
      availableMinor: balance.availableMinor,
      currency: balance.currency,
      lastUpdated: balance.updatedAt,
      estimatedRuns,
      minimumRequired: this.hostingCredits.getMinimumBalance(),
      enforcementEnabled: this.hostingCredits.isEnforcementEnabled(),
    };
  }

  /**
   * Get hosting usage history.
   */
  @Get('usage')
  @TenantParam('tenantId')
  async getUsage(
    @Query('tenantId') _tenantId: string,
    @Query('limit') limit: string = '50',
    @TenantContext() ctx: TenantContextPayload,
  ): Promise<HostingUsageResponse> {
    const entries = await this.hostingCredits.getUsageHistory(
      ctx.tenantId,
      Math.min(parseInt(limit, 10) || 50, 100),
    );

    // Calculate total spend
    const totalSpendMinor = entries.reduce((sum, e) => sum + e.costMinor, 0);

    return {
      tenantId: ctx.tenantId,
      entries,
      totalSpendMinor,
      currency: 'USD',
    };
  }

  /**
   * Get available hosting credit packages.
   */
  @Get('packages')
  async getPackages(): Promise<HostingPackagesResponse> {
    return {
      packages: this.packages,
      currency: 'USD',
      minimumAmountMinor: 500, // $5 minimum
      maximumAmountMinor: 100000000, // $1M maximum
    };
  }

  /**
   * Create a Stripe Checkout session for purchasing hosting credits.
   */
  @Post('checkout')
  @TenantParam('tenantId')
  @RequiresTenantAction('manage_billing')
  async createCheckout(
    @Body() dto: CreateHostingCheckoutDto,
    @TenantContext() ctx: TenantContextPayload,
  ): Promise<CreateHostingCheckoutResponse> {
    // Validate tenant access
    if (dto.tenantId !== ctx.tenantId) {
      throw new Error('Tenant mismatch');
    }

    // Calculate bonus if a package is selected
    let totalCreditsMinor = dto.amountMinor;
    let bonusMinor = 0;

    if (dto.packageId) {
      const selectedPackage = this.packages.find((p) => p.id === dto.packageId);
      if (selectedPackage && selectedPackage.bonusPercent > 0) {
        bonusMinor = Math.floor(
          (dto.amountMinor * selectedPackage.bonusPercent) / 100,
        );
        totalCreditsMinor = dto.amountMinor + bonusMinor;
      }
    }

    // Create checkout session with Stripe
    const session = await this.payments.createCheckout({
      tenantId: dto.tenantId,
      mode: 'payment',
      amountMinor: dto.amountMinor, // Charge the base amount
      successUrl: dto.successUrl,
      cancelUrl: dto.cancelUrl,
      metadata: {
        type: 'hosting_credits_topup',
        package_id: dto.packageId ?? 'custom',
        base_amount_minor: dto.amountMinor.toString(),
        bonus_minor: bonusMinor.toString(),
        total_credits_minor: totalCreditsMinor.toString(),
        builder_tenant_id: ctx.tenantId,
      },
      idempotencyKey: `hosting_${dto.tenantId}_${Date.now()}`,
    });

    return {
      sessionId: session.sessionId,
      url: session.url,
      expiresAt: session.expiresAt.toISOString(),
    };
  }

  /**
   * Get hosting spend summary for a period.
   */
  @Get('spend')
  @TenantParam('tenantId')
  async getSpendSummary(
    @Query('tenantId') _tenantId: string,
    @Query('startDate') startDateStr: string,
    @Query('endDate') endDateStr: string,
    @TenantContext() ctx: TenantContextPayload,
  ): Promise<{ totalMinor: number; currency: string; startDate: string; endDate: string }> {
    const startDate = startDateStr ? new Date(startDateStr) : new Date(Date.now() - 30 * 24 * 60 * 60 * 1000);
    const endDate = endDateStr ? new Date(endDateStr) : new Date();

    const { totalMinor, currency } = await this.hostingCredits.getTotalSpendForPeriod(
      ctx.tenantId,
      startDate,
      endDate,
    );

    return {
      totalMinor,
      currency,
      startDate: startDate.toISOString(),
      endDate: endDate.toISOString(),
    };
  }
}


