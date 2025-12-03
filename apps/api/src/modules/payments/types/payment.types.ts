/**
 * Payment Types for Agent Commons
 *
 * This file defines all types for the payment system, including:
 * - Stripe Connect for marketplace payouts
 * - Customer management
 * - Payment intents for per-run billing
 * - Subscriptions for credit buckets
 * - Transfers and payouts for builders
 */

// ─────────────────────────────────────────────────────────────────────────────
// Stripe Customer
// ─────────────────────────────────────────────────────────────────────────────

export interface StripeCustomer {
  customerId: string;           // cus_xxx
  tenantId: string;
  email: string | null;
  name: string | null;
  defaultPaymentMethodId: string | null;
  metadata: Record<string, unknown>;
  createdAt: Date;
  updatedAt: Date;
}

export interface CreateCustomerParams {
  tenantId: string;
  email?: string;
  name?: string;
  metadata?: Record<string, string>;
}

// ─────────────────────────────────────────────────────────────────────────────
// Stripe Connected Account (for builders/publishers)
// ─────────────────────────────────────────────────────────────────────────────

export type ConnectedAccountType = 'express' | 'standard' | 'custom';
export type BusinessType = 'individual' | 'company';

export interface StripeConnectedAccount {
  accountId: string;            // acct_xxx
  userId: string;               // Our internal user ID
  tenantId: string;
  accountType: ConnectedAccountType;
  businessType: BusinessType | null;

  // Onboarding status
  chargesEnabled: boolean;
  payoutsEnabled: boolean;
  detailsSubmitted: boolean;
  onboardingComplete: boolean;

  // Verification requirements
  requirementsCurrentlyDue: string[];
  requirementsEventuallyDue: string[];
  requirementsDisabledReason: string | null;

  // Payout settings
  defaultCurrency: string;
  payoutSchedule: PayoutSchedule;

  // Metadata
  email: string | null;
  country: string | null;
  metadata: Record<string, unknown>;
  createdAt: Date;
  updatedAt: Date;
}

export interface PayoutSchedule {
  interval: 'daily' | 'weekly' | 'monthly' | 'manual';
  weeklyAnchor?: string;      // e.g., 'monday'
  monthlyAnchor?: number;     // 1-31
  delayDays?: number;
}

export interface CreateConnectedAccountParams {
  userId: string;
  tenantId: string;
  email: string;
  country?: string;
  businessType?: BusinessType;
  accountType?: ConnectedAccountType;
  metadata?: Record<string, string>;
}

export interface OnboardingLinkParams {
  accountId: string;
  refreshUrl: string;
  returnUrl: string;
  type?: 'account_onboarding' | 'account_update';
}

export interface OnboardingLink {
  url: string;
  expiresAt: Date;
}

// ─────────────────────────────────────────────────────────────────────────────
// Payment Intent
// ─────────────────────────────────────────────────────────────────────────────

export type PaymentIntentStatus =
  | 'requires_payment_method'
  | 'requires_confirmation'
  | 'requires_action'
  | 'processing'
  | 'requires_capture'
  | 'canceled'
  | 'succeeded';

export interface PaymentIntent {
  paymentIntentId: string;      // pi_xxx
  customerId: string | null;
  tenantId: string;
  amountMinor: number;
  currency: string;
  status: PaymentIntentStatus;

  // Linked resources
  runId: string | null;
  installId: string | null;
  subscriptionId: string | null;

  // Capture mode
  captureMethod: 'automatic' | 'manual';

  // Platform fees (Connect)
  applicationFeeMinor: number;
  transferData: TransferData | null;

  // Metadata
  description: string | null;
  idempotencyKey: string | null;
  metadata: Record<string, unknown>;
  stripeMetadata: Record<string, unknown>;

  createdAt: Date;
  updatedAt: Date;
}

export interface TransferData {
  destination: string;          // acct_xxx
  amount?: number;              // Amount to transfer (if different from payment)
}

export interface CreatePaymentIntentParams {
  tenantId: string;
  customerId?: string;
  amountMinor: number;
  currency?: string;
  runId?: string;
  installId?: string;
  description?: string;

  // For Connect: split payment to builder
  applicationFeeMinor?: number;
  transferDestination?: string;
  transferAmount?: number;

  captureMethod?: 'automatic' | 'manual';
  idempotencyKey?: string;
  metadata?: Record<string, string>;
}

export interface ConfirmPaymentIntentParams {
  paymentIntentId: string;
  paymentMethodId?: string;
  returnUrl?: string;
}

export interface CapturePaymentIntentParams {
  paymentIntentId: string;
  amountToCapture?: number;     // For partial capture
}

// ─────────────────────────────────────────────────────────────────────────────
// Checkout Session
// ─────────────────────────────────────────────────────────────────────────────

export type CheckoutMode = 'payment' | 'subscription' | 'setup';

export interface CreateCheckoutParams {
  tenantId: string;
  customerId?: string;
  mode: CheckoutMode;
  successUrl: string;
  cancelUrl: string;

  // For payment mode
  lineItems?: CheckoutLineItem[];

  // For subscription mode
  priceId?: string;

  // For per-run payment
  runId?: string;
  installId?: string;
  amountMinor?: number;

  // Platform fee
  applicationFeePercent?: number;

  // Metadata
  metadata?: Record<string, string>;
  idempotencyKey?: string;
}

export interface CheckoutLineItem {
  priceId?: string;
  priceData?: {
    currency: string;
    unitAmountMinor: number;
    productData: {
      name: string;
      description?: string;
    };
  };
  quantity: number;
}

export interface CheckoutSession {
  sessionId: string;            // cs_xxx
  url: string;
  status: 'open' | 'complete' | 'expired';
  paymentIntentId: string | null;
  subscriptionId: string | null;
  customerId: string | null;
  amountTotal: number | null;
  currency: string | null;
  expiresAt: Date;
}

// ─────────────────────────────────────────────────────────────────────────────
// Subscription
// ─────────────────────────────────────────────────────────────────────────────

export type SubscriptionStatus =
  | 'active'
  | 'past_due'
  | 'unpaid'
  | 'canceled'
  | 'incomplete'
  | 'incomplete_expired'
  | 'trialing'
  | 'paused';

export interface Subscription {
  subscriptionId: string;       // sub_xxx
  customerId: string;
  tenantId: string;
  status: SubscriptionStatus;
  priceId: string;
  productId: string | null;

  // Billing period
  currentPeriodStart: Date;
  currentPeriodEnd: Date;
  cancelAtPeriodEnd: boolean;
  canceledAt: Date | null;
  endedAt: Date | null;

  // Trial
  trialStart: Date | null;
  trialEnd: Date | null;

  // Credits
  creditsIncluded: number;
  creditsRemaining: number;

  // Metadata
  metadata: Record<string, unknown>;
  stripeMetadata: Record<string, unknown>;

  createdAt: Date;
  updatedAt: Date;
}

export interface CreateSubscriptionParams {
  customerId: string;
  tenantId: string;
  priceId: string;
  trialDays?: number;
  metadata?: Record<string, string>;
  idempotencyKey?: string;
}

export interface CancelSubscriptionParams {
  subscriptionId: string;
  cancelAtPeriodEnd?: boolean;
  reason?: string;
}

// ─────────────────────────────────────────────────────────────────────────────
// Transfer (payment to connected account)
// ─────────────────────────────────────────────────────────────────────────────

export type TransferStatus = 'pending' | 'paid' | 'failed' | 'canceled';
export type TransferSourceType = 'run' | 'payout_batch' | 'manual';

export interface StripeTransfer {
  transferId: string;           // tr_xxx
  destinationAccountId: string;
  amountMinor: number;
  currency: string;
  status: TransferStatus;

  // Source
  sourceType: TransferSourceType;
  runId: string | null;
  payoutBatchId: string | null;
  sourceTransaction: string | null;

  // Metadata
  description: string | null;
  idempotencyKey: string | null;
  metadata: Record<string, unknown>;
  stripeMetadata: Record<string, unknown>;

  createdAt: Date;
  updatedAt: Date;
}

export interface CreateTransferParams {
  destinationAccountId: string;
  amountMinor: number;
  currency?: string;
  sourceType: TransferSourceType;
  runId?: string;
  payoutBatchId?: string;
  sourceTransaction?: string;
  description?: string;
  idempotencyKey?: string;
  metadata?: Record<string, string>;
}

// ─────────────────────────────────────────────────────────────────────────────
// Payout Batch
// ─────────────────────────────────────────────────────────────────────────────

export type PayoutBatchStatus = 'pending' | 'processing' | 'completed' | 'failed';

export interface PayoutBatch {
  batchId: string;
  status: PayoutBatchStatus;
  totalAmountMinor: number;
  currency: string;
  transferCount: number;
  startedAt: Date | null;
  completedAt: Date | null;
  errorMessage: string | null;
  metadata: Record<string, unknown>;
  createdAt: Date;
}

// ─────────────────────────────────────────────────────────────────────────────
// Publisher Balance
// ─────────────────────────────────────────────────────────────────────────────

export interface PublisherBalance {
  publisherId: string;          // publisher:{user_id}
  connectedAccountId: string | null;
  availableBalanceMinor: number;
  pendingBalanceMinor: number;
  lifetimeEarningsMinor: number;
  lifetimePayoutsMinor: number;
  currency: string;
  lastSyncedAt: Date;
  createdAt: Date;
  updatedAt: Date;
}

// ─────────────────────────────────────────────────────────────────────────────
// Webhook Event
// ─────────────────────────────────────────────────────────────────────────────

export interface StripeWebhookEvent {
  eventId: string;              // evt_xxx
  eventType: string;
  apiVersion: string | null;
  processed: boolean;
  processedAt: Date | null;
  processingError: string | null;
  retryCount: number;
  data: Record<string, unknown>;
  livemode: boolean;
  createdAt: Date;
}

// ─────────────────────────────────────────────────────────────────────────────
// Refund
// ─────────────────────────────────────────────────────────────────────────────

export interface CreateRefundParams {
  paymentIntentId?: string;
  chargeId?: string;
  amountMinor?: number;         // Full refund if not specified
  reason?: 'duplicate' | 'fraudulent' | 'requested_by_customer';
  runId?: string;
  metadata?: Record<string, string>;
  idempotencyKey?: string;
}

export interface Refund {
  refundId: string;             // re_xxx
  paymentIntentId: string | null;
  chargeId: string | null;
  amountMinor: number;
  currency: string;
  status: 'pending' | 'succeeded' | 'failed' | 'canceled';
  reason: string | null;
  metadata: Record<string, unknown>;
  createdAt: Date;
}

// ─────────────────────────────────────────────────────────────────────────────
// Platform Configuration
// ─────────────────────────────────────────────────────────────────────────────

export interface StripeConfig {
  secretKey: string;
  publishableKey: string;
  webhookSecret: string;
  connectWebhookSecret?: string;

  // Platform settings
  platformAccountId?: string;
  applicationFeePercent: number;  // Default platform take (e.g., 20)

  // Feature flags
  enableConnect: boolean;
  enableSubscriptions: boolean;
  enableManualPayouts: boolean;
}

// ─────────────────────────────────────────────────────────────────────────────
// Ledger Integration
// ─────────────────────────────────────────────────────────────────────────────

export interface PaymentLedgerEntry {
  runId?: string;
  paymentIntentId?: string;
  accountId: string;
  accountType: 'asset' | 'liability' | 'revenue' | 'expense';
  direction: 'debit' | 'credit';
  amountMinor: number;
  currency: string;
  description: string;
  idempotencyKey: string;
  metadata: Record<string, unknown>;
}




