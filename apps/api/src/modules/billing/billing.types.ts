/**
 * Billing Types
 *
 * Core types for the enhanced billing system.
 */

// ─────────────────────────────────────────────────────────────────────────────
// Stripe Invoice Types
// ─────────────────────────────────────────────────────────────────────────────

export interface StripeInvoiceLineItem {
  id: string;
  description: string | null;
  amountMinor: number;
  currency: string;
  quantity: number;
  periodStart: Date;
  periodEnd: Date;
}

export type StripeInvoiceStatus = 'draft' | 'open' | 'paid' | 'uncollectible' | 'void';

export interface StripeInvoice {
  invoiceId: string;
  invoiceNumber: string | null;
  customerId: string;
  subscriptionId: string | null;
  status: StripeInvoiceStatus;
  amountDueMinor: number;
  amountPaidMinor: number;
  subtotalMinor: number;
  taxMinor: number;
  totalMinor: number;
  currency: string;
  hostedInvoiceUrl: string | null;
  invoicePdfUrl: string | null;
  periodStart: Date;
  periodEnd: Date;
  dueDate: Date | null;
  paidAt: Date | null;
  lineItems: StripeInvoiceLineItem[];
  metadata: Record<string, unknown>;
  createdAt: Date;
}

export interface ListInvoicesParams {
  customerId: string;
  limit?: number;
  startingAfter?: string;
  endingBefore?: string;
  status?: StripeInvoiceStatus;
}

// ─────────────────────────────────────────────────────────────────────────────
// Customer Portal Types
// ─────────────────────────────────────────────────────────────────────────────

export type PortalFlowType =
  | 'payment_method_update'
  | 'subscription_cancel'
  | 'subscription_update';

export interface CreatePortalSessionParams {
  customerId: string;
  returnUrl: string;
  flowType?: PortalFlowType;
  subscriptionId?: string;
}

export interface PortalSession {
  sessionId: string;
  url: string;
  returnUrl: string;
  expiresAt: Date;
  createdAt: Date;
}

// ─────────────────────────────────────────────────────────────────────────────
// Spend Alerts Types
// ─────────────────────────────────────────────────────────────────────────────

export type SpendAlertStatus = 'ok' | 'warning' | 'exceeded';

export interface SpendAlertConfig {
  tenantId: string;
  enabled: boolean;
  monthlyLimitMinor: number | null;
  warningThresholdPercent: number;
  hardLimit: boolean;
  emailAlerts: boolean;
  createdAt: Date;
  updatedAt: Date;
}

export interface SpendAlertState {
  currentMonthSpendMinor: number;
  percentUsed: number;
  alertStatus: SpendAlertStatus;
}

// ─────────────────────────────────────────────────────────────────────────────
// Payment Method Types
// ─────────────────────────────────────────────────────────────────────────────

export interface StripePaymentMethodCard {
  brand: string;
  last4: string;
  expMonth: number;
  expYear: number;
  fingerprint: string;
}

export interface StripePaymentMethod {
  paymentMethodId: string;
  customerId: string | null;
  type: string;
  card: StripePaymentMethodCard | null;
  billingDetails: {
    name: string | null;
    email: string | null;
    address: {
      city: string | null;
      country: string | null;
      postalCode: string | null;
    } | null;
  };
  isDefault: boolean;
  createdAt: Date;
}

// ─────────────────────────────────────────────────────────────────────────────
// Usage Breakdown Types
// ─────────────────────────────────────────────────────────────────────────────

export type UsageGroupBy = 'helper' | 'surface' | 'day' | 'week' | 'month';

export interface UsageBreakdownParams {
  tenantId: string;
  startDate: Date;
  endDate: Date;
  groupBy: UsageGroupBy;
}

export interface UsageBreakdownRow {
  key: string;
  label: string;
  runCount: number;
  successCount: number;
  failedCount: number;
  spendMinor: number;
  avgDurationMs: number;
}

