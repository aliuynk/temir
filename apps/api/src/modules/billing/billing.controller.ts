import {
  Body,
  Controller,
  ForbiddenException,
  Get,
  Patch,
  Post,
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

import { BillingService } from './billing.service';
import {
  CreatePortalSessionDto,
  GetSpendAlertsQueryDto,
  ListInvoicesQueryDto,
  UpdateSpendAlertsDto,
  UsageBreakdownQueryDto,
  type ListInvoicesResponse,
  type ListPaymentMethodsResponse,
  type PortalSessionResponse,
  type SpendAlertsConfig,
  type UpcomingInvoiceResponse,
  type UsageBreakdownResponse,
} from './dto/billing.dto';

/**
 * BillingController v2 - Enhanced Billing Endpoints
 *
 * Provides comprehensive billing management:
 * - Invoice history with PDF downloads
 * - Stripe Customer Portal integration
 * - Spend alerts and budgets
 * - Detailed usage breakdown
 */
@Controller('v1/billing')
@UseGuards(ClerkAuthGuard, TenantGuard)
export class BillingControllerV2 {
  constructor(private readonly billingService: BillingService) {}

  // ─────────────────────────────────────────────────────────────────────────────
  // Invoices
  // ─────────────────────────────────────────────────────────────────────────────

  /**
   * List invoices for the tenant.
   * Supports pagination via cursor-based navigation.
   */
  @Get('invoices')
  @TenantParam('tenantId')
  async listInvoices(
    @Query() query: ListInvoicesQueryDto,
    @TenantContext() ctx: TenantContextPayload,
  ): Promise<ListInvoicesResponse> {
    if (query.tenantId !== ctx.tenantId) {
      throw new ForbiddenException('Tenant mismatch');
    }

    return this.billingService.listInvoices(query.tenantId, {
      limit: query.limit,
      startingAfter: query.startingAfter,
      endingBefore: query.endingBefore,
    });
  }

  /**
   * Get upcoming invoice preview (for subscriptions).
   */
  @Get('invoices/upcoming')
  @TenantParam('tenantId')
  async getUpcomingInvoice(
    @Query('tenantId') tenantId: string,
    @TenantContext() ctx: TenantContextPayload,
  ): Promise<UpcomingInvoiceResponse | null> {
    if (tenantId !== ctx.tenantId) {
      throw new ForbiddenException('Tenant mismatch');
    }

    return this.billingService.getUpcomingInvoice(tenantId);
  }

  // ─────────────────────────────────────────────────────────────────────────────
  // Customer Portal
  // ─────────────────────────────────────────────────────────────────────────────

  /**
   * Create a Stripe Customer Portal session.
   * Returns a URL to redirect the user for managing:
   * - Payment methods
   * - Subscription cancellation
   * - Billing history
   */
  @Post('portal')
  @TenantParam('tenantId')
  async createPortalSession(
    @Body() dto: CreatePortalSessionDto,
    @TenantContext() ctx: TenantContextPayload,
  ): Promise<PortalSessionResponse> {
    if (dto.tenantId !== ctx.tenantId) {
      throw new ForbiddenException('Tenant mismatch');
    }

    return this.billingService.createPortalSession(
      dto.tenantId,
      dto.returnUrl,
      dto.flowType,
    );
  }

  // ─────────────────────────────────────────────────────────────────────────────
  // Payment Methods
  // ─────────────────────────────────────────────────────────────────────────────

  /**
   * List payment methods for the tenant.
   */
  @Get('payment-methods')
  @TenantParam('tenantId')
  async listPaymentMethods(
    @Query('tenantId') tenantId: string,
    @TenantContext() ctx: TenantContextPayload,
  ): Promise<ListPaymentMethodsResponse> {
    if (tenantId !== ctx.tenantId) {
      throw new ForbiddenException('Tenant mismatch');
    }

    return this.billingService.listPaymentMethods(tenantId);
  }

  // ─────────────────────────────────────────────────────────────────────────────
  // Spend Alerts
  // ─────────────────────────────────────────────────────────────────────────────

  /**
   * Get spend alerts configuration and current state.
   */
  @Get('spend-alerts')
  @TenantParam('tenantId')
  async getSpendAlerts(
    @Query() query: GetSpendAlertsQueryDto,
    @TenantContext() ctx: TenantContextPayload,
  ): Promise<SpendAlertsConfig> {
    if (query.tenantId !== ctx.tenantId) {
      throw new ForbiddenException('Tenant mismatch');
    }

    return this.billingService.getSpendAlerts(query.tenantId);
  }

  /**
   * Update spend alerts configuration.
   */
  @Patch('spend-alerts')
  @TenantParam('tenantId')
  async updateSpendAlerts(
    @Body() dto: UpdateSpendAlertsDto,
    @TenantContext() ctx: TenantContextPayload,
  ): Promise<SpendAlertsConfig> {
    if (dto.tenantId !== ctx.tenantId) {
      throw new ForbiddenException('Tenant mismatch');
    }

    return this.billingService.updateSpendAlerts(dto);
  }

  // ─────────────────────────────────────────────────────────────────────────────
  // Usage Breakdown
  // ─────────────────────────────────────────────────────────────────────────────

  /**
   * Get detailed usage breakdown with grouping options.
   * Supports grouping by: helper, surface, day, week, month.
   */
  @Get('usage/breakdown')
  @TenantParam('tenantId')
  async getUsageBreakdown(
    @Query() query: UsageBreakdownQueryDto,
    @TenantContext() ctx: TenantContextPayload,
  ): Promise<UsageBreakdownResponse> {
    if (query.tenantId !== ctx.tenantId) {
      throw new ForbiddenException('Tenant mismatch');
    }

    return this.billingService.getUsageBreakdown(query.tenantId, {
      startDate: query.startDate,
      endDate: query.endDate,
      groupBy: query.groupBy,
    });
  }
}

