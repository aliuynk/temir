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
  type TenantContextPayload,
} from '../tenant';
import { TenantBalanceService } from '../ledger/tenant-balance.service';
import { PaymentsService } from './payments.service';

// ============================================================================
// DTOs
// ============================================================================

/**
 * Predefined credit packages for quick purchase.
 */
export interface CreditPackage {
  id: string;
  name: string;
  amountMinor: number;
  currency: string;
  bonusPercent: number; // e.g., 10 = 10% bonus
  popular?: boolean;
}

/**
 * Request to create a credits checkout session.
 */
export class CreateCreditsCheckoutDto {
  @IsString()
  tenantId!: string;

  @IsInt()
  @Min(100) // Minimum $1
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
 * Response for credits checkout.
 */
export interface CreateCreditsCheckoutResponse {
  sessionId: string;
  url: string;
  expiresAt: string;
}

/**
 * Response for credits balance.
 */
export interface CreditsBalanceResponse {
  tenantId: string;
  balanceMinor: number;
  currency: string;
  lastUpdated: string;
  // Usage context
  estimatedRuns?: number;
  averageRunCostMinor?: number;
}

/**
 * Response for available packages.
 */
export interface CreditPackagesResponse {
  packages: CreditPackage[];
  currency: string;
  minimumAmountMinor: number;
  maximumAmountMinor: number;
}

// ============================================================================
// Controller
// ============================================================================

/**
 * CreditsController handles tenant credit operations.
 *
 * Endpoints:
 * - GET  /credits/balance     - Get current credit balance
 * - GET  /credits/packages    - Get available credit packages
 * - POST /credits/checkout    - Create Stripe checkout for credits
 */
@Controller('credits')
@UseGuards(ClerkAuthGuard, TenantGuard)
export class CreditsController {
  /**
   * Predefined credit packages.
   * In production, these would come from database or config.
   */
  private readonly packages: CreditPackage[] = [
    {
      id: 'starter',
      name: 'Starter',
      amountMinor: 2500, // $25
      currency: 'USD',
      bonusPercent: 0,
    },
    {
      id: 'basic',
      name: 'Basic',
      amountMinor: 5000, // $50
      currency: 'USD',
      bonusPercent: 0,
    },
    {
      id: 'standard',
      name: 'Standard',
      amountMinor: 10000, // $100
      currency: 'USD',
      bonusPercent: 5, // 5% bonus = $105 worth
      popular: true,
    },
    {
      id: 'professional',
      name: 'Professional',
      amountMinor: 25000, // $250
      currency: 'USD',
      bonusPercent: 10, // 10% bonus = $275 worth
    },
    {
      id: 'business',
      name: 'Business',
      amountMinor: 50000, // $500
      currency: 'USD',
      bonusPercent: 15, // 15% bonus = $575 worth
    },
    {
      id: 'enterprise',
      name: 'Enterprise',
      amountMinor: 100000, // $1000
      currency: 'USD',
      bonusPercent: 20, // 20% bonus = $1200 worth
    },
  ];

  constructor(
    private readonly payments: PaymentsService,
    private readonly balanceService: TenantBalanceService,
  ) {}

  /**
   * Get current credit balance for the tenant.
   */
  @Get('balance')
  @TenantParam('tenantId')
  async getBalance(
    @Query('tenantId') _tenantId: string,
    @TenantContext() ctx: TenantContextPayload,
  ): Promise<CreditsBalanceResponse> {
    const balanceMinor = await this.balanceService.getBalanceMinor(ctx.tenantId);

    // TODO: Calculate average run cost from recent runs
    const averageRunCostMinor = 100; // Placeholder: $1 average
    const estimatedRuns = averageRunCostMinor > 0
      ? Math.floor(balanceMinor / averageRunCostMinor)
      : 0;

    return {
      tenantId: ctx.tenantId,
      balanceMinor,
      currency: 'USD',
      lastUpdated: new Date().toISOString(),
      estimatedRuns,
      averageRunCostMinor,
    };
  }

  /**
   * Get available credit packages.
   */
  @Get('packages')
  async getPackages(): Promise<CreditPackagesResponse> {
    return {
      packages: this.packages,
      currency: 'USD',
      minimumAmountMinor: 100, // $1 minimum
      maximumAmountMinor: 100000000, // $1M maximum
    };
  }

  /**
   * Create a Stripe Checkout session for purchasing credits.
   */
  @Post('checkout')
  @TenantParam('tenantId')
  async createCheckout(
    @Body() dto: CreateCreditsCheckoutDto,
    @TenantContext() ctx: TenantContextPayload,
  ): Promise<CreateCreditsCheckoutResponse> {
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
        type: 'credits_topup',
        package_id: dto.packageId ?? 'custom',
        base_amount_minor: dto.amountMinor.toString(),
        bonus_minor: bonusMinor.toString(),
        total_credits_minor: totalCreditsMinor.toString(),
      },
      idempotencyKey: `credits_${dto.tenantId}_${Date.now()}`,
    });

    return {
      sessionId: session.sessionId,
      url: session.url,
      expiresAt: session.expiresAt.toISOString(),
    };
  }
}

