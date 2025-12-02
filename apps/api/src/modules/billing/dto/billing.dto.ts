/**
 * Billing DTOs
 *
 * Data transfer objects for the enhanced billing features:
 * - Invoice history
 * - Customer Portal
 * - Spend alerts
 * - Usage breakdown
 */

import { Transform } from 'class-transformer';
import {
  IsBoolean,
  IsEnum,
  IsInt,
  IsOptional,
  IsString,
  IsUrl,
  Max,
  MaxLength,
  Min,
} from 'class-validator';

// ─────────────────────────────────────────────────────────────────────────────
// Invoice DTOs
// ─────────────────────────────────────────────────────────────────────────────

export class ListInvoicesQueryDto {
  @IsString()
  tenantId!: string;

  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(100)
  @Transform(({ value }) => (value ? parseInt(value, 10) : undefined))
  limit?: number;

  @IsOptional()
  @IsString()
  @MaxLength(64)
  startingAfter?: string;

  @IsOptional()
  @IsString()
  @MaxLength(64)
  endingBefore?: string;
}

export type InvoiceStatus = 'draft' | 'open' | 'paid' | 'uncollectible' | 'void';

export interface InvoiceLineItem {
  id: string;
  description: string | null;
  amountMinor: number;
  currency: string;
  quantity: number;
  periodStart: string;
  periodEnd: string;
}

export interface Invoice {
  invoiceId: string;
  invoiceNumber: string | null;
  status: InvoiceStatus;
  amountDueMinor: number;
  amountPaidMinor: number;
  subtotalMinor: number;
  taxMinor: number;
  totalMinor: number;
  currency: string;
  hostedInvoiceUrl: string | null;
  invoicePdfUrl: string | null;
  periodStart: string;
  periodEnd: string;
  dueDate: string | null;
  paidAt: string | null;
  lineItems: InvoiceLineItem[];
  createdAt: string;
}

export interface ListInvoicesResponse {
  invoices: Invoice[];
  hasMore: boolean;
}

// ─────────────────────────────────────────────────────────────────────────────
// Customer Portal DTOs
// ─────────────────────────────────────────────────────────────────────────────

export class CreatePortalSessionDto {
  @IsString()
  tenantId!: string;

  @IsUrl()
  @Transform(({ value, obj }) => value ?? obj.return_url)
  returnUrl!: string;

  @IsOptional()
  @IsEnum(['payment_method_update', 'subscription_cancel', 'subscription_update'])
  @Transform(({ value, obj }) => value ?? obj.flow_type)
  flowType?: 'payment_method_update' | 'subscription_cancel' | 'subscription_update';
}

export interface PortalSessionResponse {
  url: string;
  expiresAt: string;
}

// ─────────────────────────────────────────────────────────────────────────────
// Spend Alerts DTOs
// ─────────────────────────────────────────────────────────────────────────────

export class GetSpendAlertsQueryDto {
  @IsString()
  tenantId!: string;
}

export class UpdateSpendAlertsDto {
  @IsString()
  tenantId!: string;

  @IsBoolean()
  enabled!: boolean;

  @IsOptional()
  @IsInt()
  @Min(0)
  @Transform(({ value, obj }) => value ?? obj.monthly_limit_minor)
  monthlyLimitMinor?: number;

  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(100)
  @Transform(({ value, obj }) => value ?? obj.warning_threshold_percent)
  warningThresholdPercent?: number;

  @IsOptional()
  @IsBoolean()
  @Transform(({ value, obj }) => value ?? obj.hard_limit)
  hardLimit?: boolean;

  @IsOptional()
  @IsBoolean()
  @Transform(({ value, obj }) => value ?? obj.email_alerts)
  emailAlerts?: boolean;
}

export interface SpendAlertsConfig {
  tenantId: string;
  enabled: boolean;
  monthlyLimitMinor: number | null;
  warningThresholdPercent: number;
  currentMonthSpendMinor: number;
  percentUsed: number;
  hardLimit: boolean;
  emailAlerts: boolean;
  alertStatus: 'ok' | 'warning' | 'exceeded';
  updatedAt: string;
}

// ─────────────────────────────────────────────────────────────────────────────
// Usage Breakdown DTOs
// ─────────────────────────────────────────────────────────────────────────────

export class UsageBreakdownQueryDto {
  @IsString()
  tenantId!: string;

  @IsOptional()
  @IsString()
  startDate?: string;

  @IsOptional()
  @IsString()
  endDate?: string;

  @IsOptional()
  @IsEnum(['helper', 'surface', 'day', 'week', 'month'])
  groupBy?: 'helper' | 'surface' | 'day' | 'week' | 'month';
}

export interface UsageBreakdownItem {
  key: string;
  label: string;
  runCount: number;
  successCount: number;
  failedCount: number;
  spendMinor: number;
  avgDurationMs: number;
  percentOfTotal: number;
}

export interface UsageBreakdownResponse {
  tenantId: string;
  period: {
    startDate: string;
    endDate: string;
  };
  groupBy: string;
  totalSpendMinor: number;
  totalRuns: number;
  currency: string;
  breakdown: UsageBreakdownItem[];
  comparison: {
    previousPeriodSpendMinor: number;
    spendChangePercent: number;
    previousPeriodRuns: number;
    runsChangePercent: number;
  };
}

// ─────────────────────────────────────────────────────────────────────────────
// Payment Methods DTOs
// ─────────────────────────────────────────────────────────────────────────────

export interface PaymentMethod {
  paymentMethodId: string;
  type: string;
  isDefault: boolean;
  card?: {
    brand: string;
    last4: string;
    expMonth: number;
    expYear: number;
    fingerprint: string;
  };
  billingDetails: {
    name: string | null;
    email: string | null;
    address: {
      city: string | null;
      country: string | null;
      postalCode: string | null;
    } | null;
  };
  createdAt: string;
}

export interface ListPaymentMethodsResponse {
  paymentMethods: PaymentMethod[];
  defaultPaymentMethodId: string | null;
}

// ─────────────────────────────────────────────────────────────────────────────
// Upcoming Invoice DTO
// ─────────────────────────────────────────────────────────────────────────────

export interface UpcomingInvoiceResponse {
  amountDueMinor: number;
  subtotalMinor: number;
  taxMinor: number;
  totalMinor: number;
  currency: string;
  periodStart: string;
  periodEnd: string;
  lineItems: InvoiceLineItem[];
}

