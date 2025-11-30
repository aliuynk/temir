import {
  BadRequestException,
  Controller,
  Get,
  Post,
  Body,
  Query,
  Req,
  UseGuards,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import { IsString, IsOptional, IsInt, Min, Max, IsEnum } from 'class-validator';
import { Type } from 'class-transformer';
import type { Request } from 'express';

import { ClerkAuthGuard } from '../auth/clerk-auth.guard';
import { LedgerService } from '../ledger/ledger.service';
import { PaymentsService } from './payments.service';
import { PaymentsRepository } from './repositories/payments.repository';

// ============================================================================
// DTOs
// ============================================================================

export class CreateConnectedAccountDto {
  @IsString()
  email!: string;

  @IsString()
  country!: string;

  @IsOptional()
  @IsEnum(['individual', 'company'])
  businessType?: 'individual' | 'company';
}

export class GetOnboardingLinkDto {
  @IsString()
  refreshUrl!: string;

  @IsString()
  returnUrl!: string;
}

export class ListTransfersDto {
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  limit?: number = 50;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  offset?: number = 0;
}

// ============================================================================
// Response Types
// ============================================================================

export interface ConnectedAccountStatus {
  hasAccount: boolean;
  accountId: string | null;
  onboardingComplete: boolean;
  chargesEnabled: boolean;
  payoutsEnabled: boolean;
  detailsSubmitted: boolean;
  requirementsCurrentlyDue: string[];
  requirementsEventuallyDue: string[];
  country: string | null;
  email: string | null;
  createdAt: string | null;
}

export interface BuilderEarnings {
  availableBalanceMinor: number;
  pendingBalanceMinor: number;
  lifetimeEarningsMinor: number;
  lifetimePayoutsMinor: number;
  currency: string;
  lastSyncedAt: string;
}

export interface BuilderDashboardStats {
  earnings: BuilderEarnings;
  account: ConnectedAccountStatus;
  recentTransfers: TransferSummary[];
  helperStats: HelperEarningsStats[];
  periodComparison: {
    currentPeriodEarningsMinor: number;
    previousPeriodEarningsMinor: number;
    changePercent: number;
  };
}

export interface TransferSummary {
  transferId: string;
  amountMinor: number;
  currency: string;
  status: string;
  runId: string | null;
  description: string | null;
  createdAt: string;
}

export interface TransferListResponse {
  transfers: TransferSummary[];
  total: number;
  limit: number;
  offset: number;
  hasMore: boolean;
}

export interface HelperEarningsStats {
  helperId: string;
  helperName: string;
  totalEarningsMinor: number;
  runCount: number;
  currency: string;
}

// ============================================================================
// Controller
// ============================================================================

/**
 * BuilderController handles builder/publisher-specific operations.
 *
 * Endpoints for helper creators to manage their Stripe Connect accounts,
 * view earnings, and track payouts.
 *
 * All endpoints require authentication.
 */
@Controller('builder')
@UseGuards(ClerkAuthGuard)
export class BuilderController {
  constructor(
    private readonly payments: PaymentsService,
    private readonly repository: PaymentsRepository,
    private readonly ledger: LedgerService,
  ) {}

  // ─────────────────────────────────────────────────────────────────────────────
  // Account Status
  // ─────────────────────────────────────────────────────────────────────────────

  /**
   * Get the current user's connected account status.
   * Returns detailed onboarding status and requirements.
   */
  @Get('account/status')
  async getAccountStatus(@Req() req: Request): Promise<ConnectedAccountStatus> {
    const userId = this.getUserId(req);
    const account = await this.payments.getConnectedAccount(userId);

    if (!account) {
      return {
        hasAccount: false,
        accountId: null,
        onboardingComplete: false,
        chargesEnabled: false,
        payoutsEnabled: false,
        detailsSubmitted: false,
        requirementsCurrentlyDue: [],
        requirementsEventuallyDue: [],
        country: null,
        email: null,
        createdAt: null,
      };
    }

    return {
      hasAccount: true,
      accountId: account.accountId,
      onboardingComplete: account.onboardingComplete,
      chargesEnabled: account.chargesEnabled,
      payoutsEnabled: account.payoutsEnabled,
      detailsSubmitted: account.detailsSubmitted,
      requirementsCurrentlyDue: account.requirementsCurrentlyDue,
      requirementsEventuallyDue: account.requirementsEventuallyDue,
      country: account.country,
      email: account.email,
      createdAt: account.createdAt.toISOString(),
    };
  }

  /**
   * Create a connected account for the current user.
   */
  @Post('account/create')
  async createAccount(
    @Req() req: Request,
    @Body() dto: CreateConnectedAccountDto,
  ): Promise<ConnectedAccountStatus> {
    const userId = this.getUserId(req);
    const tenantId = this.getTenantId(req);

    // Check if account already exists
    const existing = await this.payments.getConnectedAccount(userId);
    if (existing) {
      throw new BadRequestException('Connected account already exists');
    }

    const account = await this.payments.createConnectedAccount({
      userId,
      tenantId,
      email: dto.email,
      country: dto.country,
      businessType: dto.businessType ?? 'individual',
    });

    return {
      hasAccount: true,
      accountId: account.accountId,
      onboardingComplete: account.onboardingComplete,
      chargesEnabled: account.chargesEnabled,
      payoutsEnabled: account.payoutsEnabled,
      detailsSubmitted: account.detailsSubmitted,
      requirementsCurrentlyDue: account.requirementsCurrentlyDue,
      requirementsEventuallyDue: account.requirementsEventuallyDue,
      country: account.country,
      email: account.email,
      createdAt: account.createdAt.toISOString(),
    };
  }

  /**
   * Get onboarding link to complete Stripe Express setup.
   */
  @Post('account/onboarding-link')
  async getOnboardingLink(
    @Req() req: Request,
    @Body() dto: GetOnboardingLinkDto,
  ): Promise<{ url: string; expiresAt: string }> {
    const userId = this.getUserId(req);
    const account = await this.payments.getConnectedAccount(userId);

    if (!account) {
      throw new NotFoundException('No connected account found. Create one first.');
    }

    const link = await this.payments.getOnboardingLink({
      accountId: account.accountId,
      refreshUrl: dto.refreshUrl,
      returnUrl: dto.returnUrl,
    });

    return {
      url: link.url,
      expiresAt: link.expiresAt.toISOString(),
    };
  }

  /**
   * Get Stripe Express Dashboard link.
   */
  @Get('account/dashboard-link')
  async getDashboardLink(@Req() req: Request): Promise<{ url: string }> {
    const userId = this.getUserId(req);
    const account = await this.payments.getConnectedAccount(userId);

    if (!account) {
      throw new NotFoundException('No connected account found');
    }

    if (!account.onboardingComplete) {
      throw new BadRequestException('Complete onboarding first');
    }

    const url = await this.payments.getExpressDashboardLink(account.accountId);

    return { url };
  }

  // ─────────────────────────────────────────────────────────────────────────────
  // Earnings
  // ─────────────────────────────────────────────────────────────────────────────

  /**
   * Get earnings summary for the current user.
   */
  @Get('earnings')
  async getEarnings(@Req() req: Request): Promise<BuilderEarnings> {
    const userId = this.getUserId(req);
    const balance = await this.payments.getPublisherBalance(userId);

    if (!balance) {
      return {
        availableBalanceMinor: 0,
        pendingBalanceMinor: 0,
        lifetimeEarningsMinor: 0,
        lifetimePayoutsMinor: 0,
        currency: 'USD',
        lastSyncedAt: new Date().toISOString(),
      };
    }

    return {
      availableBalanceMinor: balance.availableBalanceMinor,
      pendingBalanceMinor: balance.pendingBalanceMinor,
      lifetimeEarningsMinor: balance.lifetimeEarningsMinor,
      lifetimePayoutsMinor: balance.lifetimePayoutsMinor,
      currency: balance.currency,
      lastSyncedAt: balance.lastSyncedAt.toISOString(),
    };
  }

  /**
   * Get comprehensive dashboard stats for the builder.
   */
  @Get('dashboard')
  async getDashboard(@Req() req: Request): Promise<BuilderDashboardStats> {
    const userId = this.getUserId(req);

    const [accountStatus, earnings, recentTransfers, helperStats] = await Promise.all([
      this.getAccountStatus(req),
      this.getEarnings(req),
      this.getRecentTransfersInternal(userId, 5),
      this.getHelperEarningsStats(userId),
    ]);

    // Calculate period comparison (last 30 days vs previous 30 days)
    const now = new Date();
    const thirtyDaysAgo = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000);
    const sixtyDaysAgo = new Date(now.getTime() - 60 * 24 * 60 * 60 * 1000);

    const publisherId = `publisher:${userId}`;
    const [currentPeriod, previousPeriod] = await Promise.all([
      this.ledger.getAccountTotalForPeriod(publisherId, thirtyDaysAgo, now),
      this.ledger.getAccountTotalForPeriod(publisherId, sixtyDaysAgo, thirtyDaysAgo),
    ]);

    const changePercent = previousPeriod > 0
      ? Math.round(((currentPeriod - previousPeriod) / previousPeriod) * 100)
      : currentPeriod > 0 ? 100 : 0;

    return {
      earnings,
      account: accountStatus,
      recentTransfers,
      helperStats,
      periodComparison: {
        currentPeriodEarningsMinor: currentPeriod,
        previousPeriodEarningsMinor: previousPeriod,
        changePercent,
      },
    };
  }

  // ─────────────────────────────────────────────────────────────────────────────
  // Transfers/Payouts
  // ─────────────────────────────────────────────────────────────────────────────

  /**
   * Get transfer history for the current user.
   */
  @Get('transfers')
  async getTransfers(
    @Req() req: Request,
    @Query() query: ListTransfersDto,
  ): Promise<TransferListResponse> {
    const userId = this.getUserId(req);
    const account = await this.payments.getConnectedAccount(userId);

    if (!account) {
      return {
        transfers: [],
        total: 0,
        limit: query.limit ?? 50,
        offset: query.offset ?? 0,
        hasMore: false,
      };
    }

    const transfers = await this.repository.findTransfersByAccount(
      account.accountId,
      (query.limit ?? 50) + 1,
    );

    const hasMore = transfers.length > (query.limit ?? 50);
    const results = transfers.slice(0, query.limit ?? 50);

    return {
      transfers: results.map((t) => ({
        transferId: t.transferId,
        amountMinor: t.amountMinor,
        currency: t.currency,
        status: t.status,
        runId: t.runId,
        description: t.description,
        createdAt: t.createdAt.toISOString(),
      })),
      total: transfers.length, // Approximate, would need a count query for exact
      limit: query.limit ?? 50,
      offset: query.offset ?? 0,
      hasMore,
    };
  }

  // ─────────────────────────────────────────────────────────────────────────────
  // Helpers
  // ─────────────────────────────────────────────────────────────────────────────

  private async getRecentTransfersInternal(
    userId: string,
    limit: number,
  ): Promise<TransferSummary[]> {
    const account = await this.payments.getConnectedAccount(userId);

    if (!account) {
      return [];
    }

    const transfers = await this.repository.findTransfersByAccount(
      account.accountId,
      limit,
    );

    return transfers.map((t) => ({
      transferId: t.transferId,
      amountMinor: t.amountMinor,
      currency: t.currency,
      status: t.status,
      runId: t.runId,
      description: t.description,
      createdAt: t.createdAt.toISOString(),
    }));
  }

  private async getHelperEarningsStats(userId: string): Promise<HelperEarningsStats[]> {
    const publisherId = `publisher:${userId}`;
    
    // Get earnings by helper from ledger
    const stats = await this.ledger.getPublisherEarningsByHelper(publisherId);

    return stats.map((s) => ({
      helperId: s.helperId,
      helperName: s.helperName ?? s.helperId,
      totalEarningsMinor: s.totalMinor,
      runCount: s.count,
      currency: s.currency,
    }));
  }

  // ─────────────────────────────────────────────────────────────────────────────
  // Request Helpers
  // ─────────────────────────────────────────────────────────────────────────────

  private getUserId(req: Request): string {
    const userId =
      (req as any).userId ??
      (req as any).user?.userId ??
      (req as any).user?.sub;
    if (!userId) {
      throw new UnauthorizedException('Missing user ID');
    }
    return userId;
  }

  private getTenantId(req: Request): string {
    const tenantId = (req as any).tenantId ?? (req as any).user?.tenantId;
    return tenantId ?? '';
  }
}

