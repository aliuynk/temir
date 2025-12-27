import { Injectable, Logger } from '@nestjs/common';

import { ControlDbService, LedgerDbService } from '../../database';
import { TenantBalanceService } from '../ledger/tenant-balance.service';
import { StripeProvider } from '../payments/providers/stripe.provider';
import { PaymentsRepository } from '../payments/repositories/payments.repository';
import type {
  Invoice,
  InvoiceLineItem,
  ListInvoicesResponse,
  SpendAlertsConfig,
  UpdateSpendAlertsDto,
  UsageBreakdownResponse,
  UsageBreakdownItem,
  PaymentMethod,
  ListPaymentMethodsResponse,
  UpcomingInvoiceResponse,
  PortalSessionResponse,
} from './dto/billing.dto';
import type {
  SpendAlertConfig,
  SpendAlertState,
  SpendAlertStatus,
  UsageBreakdownParams,
  UsageBreakdownRow,
  UsageGroupBy,
} from './billing.types';
/**
 * BillingService handles enhanced billing operations:
 * - Invoice history retrieval
 * - Customer portal session creation
 * - Spend alerts configuration
 * - Usage breakdown analytics
 */
@Injectable()
export class BillingService {
  private readonly logger = new Logger(BillingService.name);

  // Default alert configuration
  private readonly defaultAlertConfig: Omit<
    SpendAlertConfig,
    'tenantId' | 'createdAt' | 'updatedAt'
  > = {
    enabled: false,
    monthlyLimitMinor: null,
    warningThresholdPercent: 80,
    hardLimit: false,
    emailAlerts: true,
  };

  constructor(
    private readonly stripeProvider: StripeProvider,
    private readonly paymentsRepo: PaymentsRepository,
    private readonly ledgerDb: LedgerDbService,
    private readonly controlDb: ControlDbService,
    private readonly balanceService: TenantBalanceService,
  ) {}

  // ─────────────────────────────────────────────────────────────────────────────
  // Invoice Operations
  // ─────────────────────────────────────────────────────────────────────────────

  /**
   * List invoices for a tenant.
   */
  async listInvoices(
    tenantId: string,
    options: { limit?: number; startingAfter?: string; endingBefore?: string } = {},
  ): Promise<ListInvoicesResponse> {
    const customer = await this.paymentsRepo.getCustomerByTenantId(tenantId);
    if (!customer) {
      return { invoices: [], hasMore: false };
    }

    const stripeInvoices = await this.stripeProvider.listInvoices({
      customerId: customer.customerId,
      limit: options.limit ?? 25,
      startingAfter: options.startingAfter,
      endingBefore: options.endingBefore,
    });

    const invoices: Invoice[] = stripeInvoices.invoices.map((inv) => ({
      invoiceId: inv.invoiceId,
      invoiceNumber: inv.invoiceNumber,
      status: inv.status,
      amountDueMinor: inv.amountDueMinor,
      amountPaidMinor: inv.amountPaidMinor,
      subtotalMinor: inv.subtotalMinor,
      taxMinor: inv.taxMinor,
      totalMinor: inv.totalMinor,
      currency: inv.currency,
      hostedInvoiceUrl: inv.hostedInvoiceUrl,
      invoicePdfUrl: inv.invoicePdfUrl,
      periodStart: inv.periodStart.toISOString(),
      periodEnd: inv.periodEnd.toISOString(),
      dueDate: inv.dueDate?.toISOString() ?? null,
      paidAt: inv.paidAt?.toISOString() ?? null,
      lineItems: inv.lineItems.map(
        (li): InvoiceLineItem => ({
          id: li.id,
          description: li.description,
          amountMinor: li.amountMinor,
          currency: li.currency,
          quantity: li.quantity,
          periodStart: li.periodStart.toISOString(),
          periodEnd: li.periodEnd.toISOString(),
        }),
      ),
      createdAt: inv.createdAt.toISOString(),
    }));

    return {
      invoices,
      hasMore: stripeInvoices.hasMore,
    };
  }

  /**
   * Get upcoming invoice preview (for subscriptions).
   */
  async getUpcomingInvoice(tenantId: string): Promise<UpcomingInvoiceResponse | null> {
    const customer = await this.paymentsRepo.getCustomerByTenantId(tenantId);
    if (!customer) {
      return null;
    }

    try {
      const upcoming = await this.stripeProvider.getUpcomingInvoice(customer.customerId);
      if (!upcoming) {
        return null;
      }

      return {
        amountDueMinor: upcoming.amountDueMinor,
        subtotalMinor: upcoming.subtotalMinor,
        taxMinor: upcoming.taxMinor,
        totalMinor: upcoming.totalMinor,
        currency: upcoming.currency,
        periodStart: upcoming.periodStart.toISOString(),
        periodEnd: upcoming.periodEnd.toISOString(),
        lineItems: upcoming.lineItems.map(
          (li): InvoiceLineItem => ({
            id: li.id,
            description: li.description,
            amountMinor: li.amountMinor,
            currency: li.currency,
            quantity: li.quantity,
            periodStart: li.periodStart.toISOString(),
            periodEnd: li.periodEnd.toISOString(),
          }),
        ),
      };
    } catch (error) {
      // No upcoming invoice (no subscription)
      this.logger.debug(`No upcoming invoice for tenant ${tenantId}`);
      return null;
    }
  }

  // ─────────────────────────────────────────────────────────────────────────────
  // Customer Portal
  // ─────────────────────────────────────────────────────────────────────────────

  /**
   * Create a Stripe Customer Portal session.
   */
  async createPortalSession(
    tenantId: string,
    returnUrl: string,
    flowType?: 'payment_method_update' | 'subscription_cancel' | 'subscription_update',
  ): Promise<PortalSessionResponse> {
    let customer = await this.paymentsRepo.getCustomerByTenantId(tenantId);

    // Auto-create customer if doesn't exist
    if (!customer) {
      const newCustomer = await this.stripeProvider.createCustomer({
        tenantId,
        metadata: { tenant_id: tenantId },
      });
      await this.paymentsRepo.saveCustomer({
        customerId: newCustomer.customerId,
        tenantId,
        email: newCustomer.email,
        name: newCustomer.name,
      });
      customer = { customerId: newCustomer.customerId };
    }

    // Get subscription ID if flow type requires it
    let subscriptionId: string | undefined;
    if (flowType === 'subscription_cancel' || flowType === 'subscription_update') {
      const subscription = await this.paymentsRepo.getActiveSubscription(tenantId);
      subscriptionId = subscription?.subscriptionId;
    }

    const session = await this.stripeProvider.createPortalSession({
      customerId: customer.customerId,
      returnUrl,
      flowType,
      subscriptionId,
    });

    return {
      url: session.url,
      expiresAt: session.expiresAt.toISOString(),
    };
  }

  // ─────────────────────────────────────────────────────────────────────────────
  // Payment Methods
  // ─────────────────────────────────────────────────────────────────────────────

  /**
   * List payment methods for a tenant.
   */
  async listPaymentMethods(tenantId: string): Promise<ListPaymentMethodsResponse> {
    const customer = await this.paymentsRepo.getCustomerByTenantId(tenantId);
    if (!customer) {
      return { paymentMethods: [], defaultPaymentMethodId: null };
    }

    const methods = await this.stripeProvider.listPaymentMethods(customer.customerId);
    const customerData = await this.stripeProvider.getCustomer(customer.customerId);
    const defaultId = customerData?.defaultPaymentMethodId ?? null;

    const paymentMethods: PaymentMethod[] = methods.map((pm) => ({
      paymentMethodId: pm.paymentMethodId,
      type: pm.type,
      isDefault: pm.paymentMethodId === defaultId,
      card: pm.card
        ? {
            brand: pm.card.brand,
            last4: pm.card.last4,
            expMonth: pm.card.expMonth,
            expYear: pm.card.expYear,
            fingerprint: pm.card.fingerprint,
          }
        : undefined,
      billingDetails: {
        name: pm.billingDetails.name,
        email: pm.billingDetails.email,
        address: pm.billingDetails.address,
      },
      createdAt: pm.createdAt.toISOString(),
    }));

    return {
      paymentMethods,
      defaultPaymentMethodId: defaultId,
    };
  }

  // ─────────────────────────────────────────────────────────────────────────────
  // Spend Alerts
  // ─────────────────────────────────────────────────────────────────────────────

  /**
   * Get spend alerts configuration and current state.
   */
  async getSpendAlerts(tenantId: string): Promise<SpendAlertsConfig> {
    const config = await this.getOrCreateAlertConfig(tenantId);
    const state = await this.calculateAlertState(tenantId, config);

    return {
      tenantId,
      enabled: config.enabled,
      monthlyLimitMinor: config.monthlyLimitMinor,
      warningThresholdPercent: config.warningThresholdPercent,
      currentMonthSpendMinor: state.currentMonthSpendMinor,
      percentUsed: state.percentUsed,
      hardLimit: config.hardLimit,
      emailAlerts: config.emailAlerts,
      alertStatus: state.alertStatus,
      updatedAt: config.updatedAt.toISOString(),
    };
  }

  /**
   * Update spend alerts configuration.
   */
  async updateSpendAlerts(dto: UpdateSpendAlertsDto): Promise<SpendAlertsConfig> {
    const now = new Date();

    // Upsert the configuration
    await this.controlDb.query(
      `
        INSERT INTO app_control.spend_alert_configs (
          tenant_id, enabled, monthly_limit_minor, warning_threshold_percent,
          hard_limit, email_alerts, created_at, updated_at
        ) VALUES ($1, $2, $3, $4, $5, $6, $7, $7)
        ON CONFLICT (tenant_id) DO UPDATE SET
          enabled = EXCLUDED.enabled,
          monthly_limit_minor = EXCLUDED.monthly_limit_minor,
          warning_threshold_percent = EXCLUDED.warning_threshold_percent,
          hard_limit = EXCLUDED.hard_limit,
          email_alerts = EXCLUDED.email_alerts,
          updated_at = EXCLUDED.updated_at
      `,
      [
        dto.tenantId,
        dto.enabled,
        dto.monthlyLimitMinor ?? null,
        dto.warningThresholdPercent ?? 80,
        dto.hardLimit ?? false,
        dto.emailAlerts ?? true,
        now.toISOString(),
      ],
    );

    return this.getSpendAlerts(dto.tenantId);
  }

  private async getOrCreateAlertConfig(tenantId: string): Promise<SpendAlertConfig> {
    const result = await this.controlDb.query<{
      tenant_id: string;
      enabled: boolean;
      monthly_limit_minor: string | null;
      warning_threshold_percent: number;
      hard_limit: boolean;
      email_alerts: boolean;
      created_at: string;
      updated_at: string;
    }>(
      `
        SELECT * FROM app_control.spend_alert_configs
        WHERE tenant_id = $1
      `,
      [tenantId],
    );

    if (result.rows[0]) {
      const row = result.rows[0];
      return {
        tenantId: row.tenant_id,
        enabled: row.enabled,
        monthlyLimitMinor: row.monthly_limit_minor ? parseInt(row.monthly_limit_minor, 10) : null,
        warningThresholdPercent: row.warning_threshold_percent,
        hardLimit: row.hard_limit,
        emailAlerts: row.email_alerts,
        createdAt: new Date(row.created_at),
        updatedAt: new Date(row.updated_at),
      };
    }

    // Return default config (not persisted yet)
    const now = new Date();
    return {
      tenantId,
      ...this.defaultAlertConfig,
      createdAt: now,
      updatedAt: now,
    };
  }

  private async calculateAlertState(
    tenantId: string,
    config: SpendAlertConfig,
  ): Promise<SpendAlertState> {
    // Get current month's spend
    const now = new Date();
    const monthStart = new Date(now.getFullYear(), now.getMonth(), 1);

    const result = await this.ledgerDb.query<{ total_spend: string }>(
      `
        SELECT COALESCE(SUM(minor), 0) as total_spend
        FROM app_ledger.ledger_entries
        WHERE account_id = $1
          AND direction = 'debit'
          AND ts >= $2
      `,
      [`balance:tenant:${tenantId}`, monthStart.toISOString()],
    );

    const currentMonthSpendMinor = parseInt(result.rows[0]?.total_spend ?? '0', 10);

    // Calculate percent used
    let percentUsed = 0;
    if (config.monthlyLimitMinor && config.monthlyLimitMinor > 0) {
      percentUsed = Math.round((currentMonthSpendMinor / config.monthlyLimitMinor) * 100);
    }

    // Determine alert status
    let alertStatus: SpendAlertStatus = 'ok';
    if (config.enabled && config.monthlyLimitMinor) {
      if (percentUsed >= 100) {
        alertStatus = 'exceeded';
      } else if (percentUsed >= config.warningThresholdPercent) {
        alertStatus = 'warning';
      }
    }

    return {
      currentMonthSpendMinor,
      percentUsed,
      alertStatus,
    };
  }

  // ─────────────────────────────────────────────────────────────────────────────
  // Usage Breakdown
  // ─────────────────────────────────────────────────────────────────────────────

  /**
   * Get detailed usage breakdown with grouping.
   */
  async getUsageBreakdown(
    tenantId: string,
    options: {
      startDate?: string;
      endDate?: string;
      groupBy?: UsageGroupBy;
    } = {},
  ): Promise<UsageBreakdownResponse> {
    const now = new Date();
    const startDate = options.startDate
      ? new Date(options.startDate)
      : new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000);
    const endDate = options.endDate ? new Date(options.endDate) : now;
    const groupBy = options.groupBy ?? 'helper';

    // Get breakdown data
    const breakdown = await this.queryUsageBreakdown({
      tenantId,
      startDate,
      endDate,
      groupBy,
    });

    // Calculate totals
    const totalSpendMinor = breakdown.reduce((sum, item) => sum + item.spendMinor, 0);
    const totalRuns = breakdown.reduce((sum, item) => sum + item.runCount, 0);

    // Calculate percent of total for each item
    const items: UsageBreakdownItem[] = breakdown.map((row) => ({
      key: row.key,
      label: row.label,
      runCount: row.runCount,
      successCount: row.successCount,
      failedCount: row.failedCount,
      spendMinor: row.spendMinor,
      avgDurationMs: row.avgDurationMs,
      percentOfTotal:
        totalSpendMinor > 0 ? Math.round((row.spendMinor / totalSpendMinor) * 100) : 0,
    }));

    // Get comparison period (same duration, prior period)
    const periodDuration = endDate.getTime() - startDate.getTime();
    const previousStartDate = new Date(startDate.getTime() - periodDuration);
    const previousEndDate = startDate;

    const previousBreakdown = await this.queryUsageBreakdown({
      tenantId,
      startDate: previousStartDate,
      endDate: previousEndDate,
      groupBy,
    });

    const previousSpendMinor = previousBreakdown.reduce((sum, item) => sum + item.spendMinor, 0);
    const previousRuns = previousBreakdown.reduce((sum, item) => sum + item.runCount, 0);

    const spendChangePercent =
      previousSpendMinor > 0
        ? Math.round(((totalSpendMinor - previousSpendMinor) / previousSpendMinor) * 100)
        : 0;
    const runsChangePercent =
      previousRuns > 0 ? Math.round(((totalRuns - previousRuns) / previousRuns) * 100) : 0;

    return {
      tenantId,
      period: {
        startDate: startDate.toISOString(),
        endDate: endDate.toISOString(),
      },
      groupBy,
      totalSpendMinor,
      totalRuns,
      currency: 'USD',
      breakdown: items,
      comparison: {
        previousPeriodSpendMinor: previousSpendMinor,
        spendChangePercent,
        previousPeriodRuns: previousRuns,
        runsChangePercent,
      },
    };
  }

  private async queryUsageBreakdown(params: UsageBreakdownParams): Promise<UsageBreakdownRow[]> {
    const { tenantId, startDate, endDate, groupBy } = params;

    // Determine grouping expression
    let groupExpr: string;
    let labelExpr: string;
    switch (groupBy) {
      case 'helper':
        groupExpr = 'r.helper_id';
        labelExpr = 'COALESCE(h.name, r.helper_id)';
        break;
      case 'surface':
        groupExpr = 'r.surface';
        labelExpr = 'r.surface';
        break;
      case 'day':
        groupExpr = 'DATE(r.created_at)::text';
        labelExpr = "TO_CHAR(r.created_at, 'YYYY-MM-DD')";
        break;
      case 'week':
        groupExpr = "DATE_TRUNC('week', r.created_at)::date::text";
        labelExpr = "TO_CHAR(DATE_TRUNC('week', r.created_at), 'YYYY-MM-DD')";
        break;
      case 'month':
        groupExpr = "DATE_TRUNC('month', r.created_at)::date::text";
        labelExpr = "TO_CHAR(DATE_TRUNC('month', r.created_at), 'YYYY-MM')";
        break;
      default:
        groupExpr = 'r.helper_id';
        labelExpr = 'COALESCE(h.name, r.helper_id)';
    }

    const query = `
      SELECT
        ${groupExpr} as key,
        ${labelExpr} as label,
        COUNT(*) as run_count,
        COUNT(CASE WHEN r.status = 'succeeded' THEN 1 END) as success_count,
        COUNT(CASE WHEN r.status = 'failed' THEN 1 END) as failed_count,
        COALESCE(SUM(r.price_minor), 0) as spend_minor,
        COALESCE(AVG(r.duration_ms), 0) as avg_duration_ms
      FROM app_control.runs r
      LEFT JOIN app_control.helpers h ON r.helper_id = h.helper_id AND r.helper_version = h.version
      WHERE r.tenant_id = $1
        AND r.created_at >= $2
        AND r.created_at <= $3
      GROUP BY ${groupExpr}, ${labelExpr}
      ORDER BY spend_minor DESC
      LIMIT 50
    `;

    const result = await this.controlDb.query<{
      key: string;
      label: string;
      run_count: string;
      success_count: string;
      failed_count: string;
      spend_minor: string;
      avg_duration_ms: string;
    }>(query, [tenantId, startDate.toISOString(), endDate.toISOString()]);

    return result.rows.map((row) => ({
      key: row.key,
      label: row.label || row.key,
      runCount: parseInt(row.run_count, 10),
      successCount: parseInt(row.success_count, 10),
      failedCount: parseInt(row.failed_count, 10),
      spendMinor: parseInt(row.spend_minor, 10),
      avgDurationMs: Math.round(parseFloat(row.avg_duration_ms)),
    }));
  }
}
