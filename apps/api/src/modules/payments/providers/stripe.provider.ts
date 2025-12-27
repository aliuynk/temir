import type { OnModuleInit } from '@nestjs/common';
import { Injectable, Logger } from '@nestjs/common';
import Stripe from 'stripe';

import type {
  CancelSubscriptionParams,
  CapturePaymentIntentParams,
  CheckoutSession,
  ConfirmPaymentIntentParams,
  CreateCheckoutParams,
  CreateConnectedAccountParams,
  CreateCustomerParams,
  CreatePaymentIntentParams,
  CreateRefundParams,
  CreateSubscriptionParams,
  CreateTransferParams,
  OnboardingLink,
  OnboardingLinkParams,
  PaymentIntent,
  PaymentIntentStatus,
  Refund,
  StripeConfig,
  StripeConnectedAccount,
  StripeCustomer,
  StripeTransfer,
  Subscription,
  SubscriptionStatus,
  TransferStatus,
} from '../types/payment.types';

/**
 * Stripe Provider
 *
 * Low-level wrapper around the Stripe SDK. This provider handles all direct
 * communication with Stripe APIs and converts between Stripe types and our
 * internal types.
 *
 * Key responsibilities:
 * - Customer management
 * - Connect account management (Express accounts for builders)
 * - Payment intents for per-run payments
 * - Checkout sessions
 * - Subscriptions for credit buckets
 * - Transfers to connected accounts
 * - Refunds
 *
 * This provider does NOT handle:
 * - Database persistence (that's in repositories)
 * - Business logic (that's in PaymentsService)
 * - Ledger entries (that's in LedgerService)
 */
@Injectable()
export class StripeProvider implements OnModuleInit {
  private readonly logger = new Logger(StripeProvider.name);
  private stripe!: Stripe;
  private config!: StripeConfig;

  async onModuleInit() {
    this.config = this.loadConfig();

    if (!this.config.secretKey) {
      this.logger.warn('Stripe secret key not configured - payments will fail');
      return;
    }

    this.stripe = new Stripe(this.config.secretKey, {
      typescript: true,
      appInfo: {
        name: 'Temir',
        version: '1.0.0',
      },
    });

    this.logger.log('Stripe provider initialized');
  }

  private loadConfig(): StripeConfig {
    return {
      secretKey: process.env.STRIPE_SECRET_KEY ?? '',
      publishableKey: process.env.STRIPE_PUBLISHABLE_KEY ?? '',
      webhookSecret: process.env.STRIPE_WEBHOOK_SECRET ?? '',
      connectWebhookSecret: process.env.STRIPE_CONNECT_WEBHOOK_SECRET,
      platformAccountId: process.env.STRIPE_PLATFORM_ACCOUNT_ID,
      applicationFeePercent: Number(process.env.STRIPE_APPLICATION_FEE_PERCENT ?? 20),
      enableConnect: process.env.STRIPE_ENABLE_CONNECT !== 'false',
      enableSubscriptions: process.env.STRIPE_ENABLE_SUBSCRIPTIONS !== 'false',
      enableManualPayouts: process.env.STRIPE_ENABLE_MANUAL_PAYOUTS === 'true',
    };
  }

  getConfig(): StripeConfig {
    return this.config;
  }

  isConfigured(): boolean {
    return Boolean(this.config.secretKey);
  }

  // ─────────────────────────────────────────────────────────────────────────────
  // Customer Management
  // ─────────────────────────────────────────────────────────────────────────────

  async createCustomer(params: CreateCustomerParams): Promise<StripeCustomer> {
    const customer = await this.stripe.customers.create({
      email: params.email,
      name: params.name,
      metadata: {
        tenant_id: params.tenantId,
        ...params.metadata,
      },
    });

    return this.mapCustomer(customer, params.tenantId);
  }

  async getCustomer(customerId: string): Promise<StripeCustomer | null> {
    try {
      const customer = await this.stripe.customers.retrieve(customerId);
      if (customer.deleted) return null;

      const tenantId = (customer as Stripe.Customer).metadata?.tenant_id ?? '';
      return this.mapCustomer(customer as Stripe.Customer, tenantId);
    } catch (error) {
      if ((error as Stripe.errors.StripeError).code === 'resource_missing') {
        return null;
      }
      throw error;
    }
  }

  async updateCustomer(
    customerId: string,
    params: Partial<CreateCustomerParams>,
  ): Promise<StripeCustomer> {
    const customer = await this.stripe.customers.update(customerId, {
      email: params.email,
      name: params.name,
      metadata: params.metadata,
    });

    const tenantId = customer.metadata?.tenant_id ?? '';
    return this.mapCustomer(customer, tenantId);
  }

  private mapCustomer(customer: Stripe.Customer, tenantId: string): StripeCustomer {
    // Extract default payment method from invoice_settings (Stripe v20+ API)
    const defaultPm = customer.invoice_settings?.default_payment_method;
    const defaultPaymentMethodId =
      typeof defaultPm === 'string' ? defaultPm : (defaultPm?.id ?? null);

    return {
      customerId: customer.id,
      tenantId,
      email: customer.email ?? null,
      name: customer.name ?? null,
      defaultPaymentMethodId,
      metadata: customer.metadata as Record<string, unknown>,
      createdAt: new Date(customer.created * 1000),
      updatedAt: new Date(),
    };
  }

  // ─────────────────────────────────────────────────────────────────────────────
  // Connected Accounts (Stripe Connect)
  // ─────────────────────────────────────────────────────────────────────────────

  async createConnectedAccount(
    params: CreateConnectedAccountParams,
  ): Promise<StripeConnectedAccount> {
    const account = await this.stripe.accounts.create({
      type: params.accountType ?? 'express',
      country: params.country ?? 'US',
      email: params.email,
      business_type: params.businessType,
      capabilities: {
        card_payments: { requested: true },
        transfers: { requested: true },
      },
      metadata: {
        user_id: params.userId,
        tenant_id: params.tenantId,
        ...params.metadata,
      },
    });

    return this.mapConnectedAccount(account, params.userId, params.tenantId);
  }

  async getConnectedAccount(accountId: string): Promise<StripeConnectedAccount | null> {
    try {
      const account = await this.stripe.accounts.retrieve(accountId);
      const userId = account.metadata?.user_id ?? '';
      const tenantId = account.metadata?.tenant_id ?? '';
      return this.mapConnectedAccount(account, userId, tenantId);
    } catch (error) {
      if ((error as Stripe.errors.StripeError).code === 'resource_missing') {
        return null;
      }
      throw error;
    }
  }

  async createAccountOnboardingLink(params: OnboardingLinkParams): Promise<OnboardingLink> {
    const link = await this.stripe.accountLinks.create({
      account: params.accountId,
      refresh_url: params.refreshUrl,
      return_url: params.returnUrl,
      type: params.type ?? 'account_onboarding',
    });

    return {
      url: link.url,
      expiresAt: new Date(link.expires_at * 1000),
    };
  }

  async createLoginLink(accountId: string): Promise<string> {
    const link = await this.stripe.accounts.createLoginLink(accountId);
    return link.url;
  }

  private mapConnectedAccount(
    account: Stripe.Account,
    userId: string,
    tenantId: string,
  ): StripeConnectedAccount {
    return {
      accountId: account.id,
      userId,
      tenantId,
      accountType: (account.type as 'express' | 'standard' | 'custom') ?? 'express',
      businessType: account.business_type as 'individual' | 'company' | null,
      chargesEnabled: account.charges_enabled ?? false,
      payoutsEnabled: account.payouts_enabled ?? false,
      detailsSubmitted: account.details_submitted ?? false,
      onboardingComplete:
        account.charges_enabled === true &&
        account.payouts_enabled === true &&
        account.details_submitted === true,
      requirementsCurrentlyDue: account.requirements?.currently_due ?? [],
      requirementsEventuallyDue: account.requirements?.eventually_due ?? [],
      requirementsDisabledReason: account.requirements?.disabled_reason ?? null,
      defaultCurrency: account.default_currency?.toUpperCase() ?? 'USD',
      payoutSchedule: {
        interval: (account.settings?.payouts?.schedule?.interval as any) ?? 'daily',
        weeklyAnchor: account.settings?.payouts?.schedule?.weekly_anchor,
        monthlyAnchor: account.settings?.payouts?.schedule?.monthly_anchor,
        delayDays: account.settings?.payouts?.schedule?.delay_days,
      },
      email: account.email ?? null,
      country: account.country ?? null,
      metadata: account.metadata as Record<string, unknown>,
      createdAt: new Date((account.created ?? Date.now() / 1000) * 1000),
      updatedAt: new Date(),
    };
  }

  // ─────────────────────────────────────────────────────────────────────────────
  // Payment Intents
  // ─────────────────────────────────────────────────────────────────────────────

  async createPaymentIntent(params: CreatePaymentIntentParams): Promise<PaymentIntent> {
    const createParams: Stripe.PaymentIntentCreateParams = {
      amount: params.amountMinor,
      currency: params.currency?.toLowerCase() ?? 'usd',
      customer: params.customerId,
      capture_method: params.captureMethod ?? 'automatic',
      description: params.description,
      metadata: {
        tenant_id: params.tenantId,
        run_id: params.runId ?? '',
        install_id: params.installId ?? '',
        ...params.metadata,
      },
    };

    // Add Connect parameters if transferring to a connected account
    if (params.transferDestination) {
      createParams.application_fee_amount = params.applicationFeeMinor;
      createParams.transfer_data = {
        destination: params.transferDestination,
        amount: params.transferAmount,
      };
    }

    const options: Stripe.RequestOptions = {};
    if (params.idempotencyKey) {
      options.idempotencyKey = params.idempotencyKey;
    }

    const intent = await this.stripe.paymentIntents.create(createParams, options);
    return this.mapPaymentIntent(intent, params.tenantId);
  }

  async getPaymentIntent(paymentIntentId: string): Promise<PaymentIntent | null> {
    try {
      const intent = await this.stripe.paymentIntents.retrieve(paymentIntentId);
      const tenantId = intent.metadata?.tenant_id ?? '';
      return this.mapPaymentIntent(intent, tenantId);
    } catch (error) {
      if ((error as Stripe.errors.StripeError).code === 'resource_missing') {
        return null;
      }
      throw error;
    }
  }

  async confirmPaymentIntent(params: ConfirmPaymentIntentParams): Promise<PaymentIntent> {
    const intent = await this.stripe.paymentIntents.confirm(params.paymentIntentId, {
      payment_method: params.paymentMethodId,
      return_url: params.returnUrl,
    });

    const tenantId = intent.metadata?.tenant_id ?? '';
    return this.mapPaymentIntent(intent, tenantId);
  }

  async capturePaymentIntent(params: CapturePaymentIntentParams): Promise<PaymentIntent> {
    const intent = await this.stripe.paymentIntents.capture(params.paymentIntentId, {
      amount_to_capture: params.amountToCapture,
    });

    const tenantId = intent.metadata?.tenant_id ?? '';
    return this.mapPaymentIntent(intent, tenantId);
  }

  async cancelPaymentIntent(paymentIntentId: string): Promise<PaymentIntent> {
    const intent = await this.stripe.paymentIntents.cancel(paymentIntentId);
    const tenantId = intent.metadata?.tenant_id ?? '';
    return this.mapPaymentIntent(intent, tenantId);
  }

  private mapPaymentIntent(intent: Stripe.PaymentIntent, tenantId: string): PaymentIntent {
    return {
      paymentIntentId: intent.id,
      customerId:
        typeof intent.customer === 'string' ? intent.customer : (intent.customer?.id ?? null),
      tenantId,
      amountMinor: intent.amount,
      currency: intent.currency.toUpperCase(),
      status: intent.status as PaymentIntentStatus,
      runId: intent.metadata?.run_id || null,
      installId: intent.metadata?.install_id || null,
      subscriptionId: null, // Set by caller if applicable
      captureMethod: intent.capture_method as 'automatic' | 'manual',
      applicationFeeMinor: intent.application_fee_amount ?? 0,
      transferData: intent.transfer_data
        ? {
            destination:
              typeof intent.transfer_data.destination === 'string'
                ? intent.transfer_data.destination
                : (intent.transfer_data.destination?.id ?? ''),
            amount: intent.transfer_data.amount ?? undefined,
          }
        : null,
      description: intent.description,
      idempotencyKey: null, // Not returned by Stripe
      metadata: intent.metadata as Record<string, unknown>,
      stripeMetadata: {
        latestCharge: intent.latest_charge,
        clientSecret: intent.client_secret,
        paymentMethod: intent.payment_method,
      },
      createdAt: new Date(intent.created * 1000),
      updatedAt: new Date(),
    };
  }

  // ─────────────────────────────────────────────────────────────────────────────
  // Checkout Sessions
  // ─────────────────────────────────────────────────────────────────────────────

  async createCheckoutSession(params: CreateCheckoutParams): Promise<CheckoutSession> {
    const sessionParams: Stripe.Checkout.SessionCreateParams = {
      mode: params.mode,
      success_url: params.successUrl,
      cancel_url: params.cancelUrl,
      customer: params.customerId,
      metadata: {
        tenant_id: params.tenantId,
        run_id: params.runId ?? '',
        install_id: params.installId ?? '',
        ...params.metadata,
      },
    };

    if (params.mode === 'payment') {
      if (params.lineItems && params.lineItems.length > 0) {
        sessionParams.line_items = params.lineItems.map((item) => ({
          price: item.priceId,
          price_data: item.priceData
            ? {
                currency: item.priceData.currency.toLowerCase(),
                unit_amount: item.priceData.unitAmountMinor,
                product_data: {
                  name: item.priceData.productData.name,
                  description: item.priceData.productData.description,
                },
              }
            : undefined,
          quantity: item.quantity,
        }));
      } else if (params.amountMinor) {
        sessionParams.line_items = [
          {
            price_data: {
              currency: 'usd',
              unit_amount: params.amountMinor,
              product_data: {
                name: 'Helper Run',
                description: `Run ID: ${params.runId}`,
              },
            },
            quantity: 1,
          },
        ];
      }

      if (params.applicationFeePercent) {
        sessionParams.payment_intent_data = {
          application_fee_amount: Math.round(
            (params.amountMinor ?? 0) * (params.applicationFeePercent / 100),
          ),
        };
      }
    }

    if (params.mode === 'subscription') {
      sessionParams.line_items = [
        {
          price: params.priceId,
          quantity: 1,
        },
      ];
    }

    const options: Stripe.RequestOptions = {};
    if (params.idempotencyKey) {
      options.idempotencyKey = params.idempotencyKey;
    }

    const session = await this.stripe.checkout.sessions.create(sessionParams, options);
    return this.mapCheckoutSession(session);
  }

  async getCheckoutSession(sessionId: string): Promise<CheckoutSession | null> {
    try {
      const session = await this.stripe.checkout.sessions.retrieve(sessionId);
      return this.mapCheckoutSession(session);
    } catch (error) {
      if ((error as Stripe.errors.StripeError).code === 'resource_missing') {
        return null;
      }
      throw error;
    }
  }

  private mapCheckoutSession(session: Stripe.Checkout.Session): CheckoutSession {
    return {
      sessionId: session.id,
      url: session.url ?? '',
      status: session.status as 'open' | 'complete' | 'expired',
      paymentIntentId:
        typeof session.payment_intent === 'string'
          ? session.payment_intent
          : (session.payment_intent?.id ?? null),
      subscriptionId:
        typeof session.subscription === 'string'
          ? session.subscription
          : (session.subscription?.id ?? null),
      customerId:
        typeof session.customer === 'string' ? session.customer : (session.customer?.id ?? null),
      amountTotal: session.amount_total,
      currency: session.currency?.toUpperCase() ?? null,
      expiresAt: new Date(session.expires_at * 1000),
    };
  }

  // ─────────────────────────────────────────────────────────────────────────────
  // Subscriptions
  // ─────────────────────────────────────────────────────────────────────────────

  async createSubscription(params: CreateSubscriptionParams): Promise<Subscription> {
    const subParams: Stripe.SubscriptionCreateParams = {
      customer: params.customerId,
      items: [{ price: params.priceId }],
      metadata: {
        tenant_id: params.tenantId,
        ...params.metadata,
      },
    };

    if (params.trialDays) {
      subParams.trial_period_days = params.trialDays;
    }

    const options: Stripe.RequestOptions = {};
    if (params.idempotencyKey) {
      options.idempotencyKey = params.idempotencyKey;
    }

    const subscription = await this.stripe.subscriptions.create(subParams, options);
    return this.mapSubscription(subscription, params.tenantId);
  }

  async getSubscription(subscriptionId: string): Promise<Subscription | null> {
    try {
      const subscription = await this.stripe.subscriptions.retrieve(subscriptionId);
      const tenantId = subscription.metadata?.tenant_id ?? '';
      return this.mapSubscription(subscription, tenantId);
    } catch (error) {
      if ((error as Stripe.errors.StripeError).code === 'resource_missing') {
        return null;
      }
      throw error;
    }
  }

  async cancelSubscription(params: CancelSubscriptionParams): Promise<Subscription> {
    let subscription: Stripe.Subscription;

    if (params.cancelAtPeriodEnd) {
      subscription = await this.stripe.subscriptions.update(params.subscriptionId, {
        cancel_at_period_end: true,
        metadata: params.reason ? { cancel_reason: params.reason } : undefined,
      });
    } else {
      subscription = await this.stripe.subscriptions.cancel(params.subscriptionId);
    }

    const tenantId = subscription.metadata?.tenant_id ?? '';
    return this.mapSubscription(subscription, tenantId);
  }

  private mapSubscription(subscription: Stripe.Subscription, tenantId: string): Subscription {
    const priceId = subscription.items.data[0]?.price.id ?? '';
    const productId =
      typeof subscription.items.data[0]?.price.product === 'string'
        ? subscription.items.data[0].price.product
        : (subscription.items.data[0]?.price.product?.id ?? null);

    // Access billing period from the subscription object (API version compatibility)
    const sub = subscription as any;
    const currentPeriodStart =
      sub.current_period_start ?? sub.billing_cycle_anchor ?? Date.now() / 1000;
    const currentPeriodEnd = sub.current_period_end ?? currentPeriodStart + 30 * 24 * 60 * 60;

    return {
      subscriptionId: subscription.id,
      customerId:
        typeof subscription.customer === 'string'
          ? subscription.customer
          : subscription.customer.id,
      tenantId,
      status: subscription.status as SubscriptionStatus,
      priceId,
      productId,
      currentPeriodStart: new Date(currentPeriodStart * 1000),
      currentPeriodEnd: new Date(currentPeriodEnd * 1000),
      cancelAtPeriodEnd: subscription.cancel_at_period_end,
      canceledAt: subscription.canceled_at ? new Date(subscription.canceled_at * 1000) : null,
      endedAt: subscription.ended_at ? new Date(subscription.ended_at * 1000) : null,
      trialStart: subscription.trial_start ? new Date(subscription.trial_start * 1000) : null,
      trialEnd: subscription.trial_end ? new Date(subscription.trial_end * 1000) : null,
      creditsIncluded: 0, // Set by caller based on product
      creditsRemaining: 0, // Managed by our system
      metadata: subscription.metadata as Record<string, unknown>,
      stripeMetadata: {
        latestInvoice: subscription.latest_invoice,
        defaultPaymentMethod: subscription.default_payment_method,
      },
      createdAt: new Date(subscription.created * 1000),
      updatedAt: new Date(),
    };
  }

  // ─────────────────────────────────────────────────────────────────────────────
  // Transfers (to connected accounts)
  // ─────────────────────────────────────────────────────────────────────────────

  async createTransfer(params: CreateTransferParams): Promise<StripeTransfer> {
    const transferParams: Stripe.TransferCreateParams = {
      amount: params.amountMinor,
      currency: params.currency?.toLowerCase() ?? 'usd',
      destination: params.destinationAccountId,
      source_transaction: params.sourceTransaction,
      description: params.description,
      metadata: {
        source_type: params.sourceType,
        run_id: params.runId ?? '',
        payout_batch_id: params.payoutBatchId ?? '',
        ...params.metadata,
      },
    };

    const options: Stripe.RequestOptions = {};
    if (params.idempotencyKey) {
      options.idempotencyKey = params.idempotencyKey;
    }

    const transfer = await this.stripe.transfers.create(transferParams, options);
    return this.mapTransfer(transfer, params);
  }

  async getTransfer(transferId: string): Promise<StripeTransfer | null> {
    try {
      const transfer = await this.stripe.transfers.retrieve(transferId);
      return this.mapTransfer(transfer, {
        destinationAccountId:
          typeof transfer.destination === 'string'
            ? transfer.destination
            : (transfer.destination?.id ?? ''),
        amountMinor: transfer.amount,
        sourceType: (transfer.metadata?.source_type as any) ?? 'manual',
        runId: transfer.metadata?.run_id,
        payoutBatchId: transfer.metadata?.payout_batch_id,
      });
    } catch (error) {
      if ((error as Stripe.errors.StripeError).code === 'resource_missing') {
        return null;
      }
      throw error;
    }
  }

  private mapTransfer(
    transfer: Stripe.Transfer,
    params: Partial<CreateTransferParams>,
  ): StripeTransfer {
    return {
      transferId: transfer.id,
      destinationAccountId:
        typeof transfer.destination === 'string'
          ? transfer.destination
          : (transfer.destination?.id ?? ''),
      amountMinor: transfer.amount,
      currency: transfer.currency.toUpperCase(),
      status: 'paid' as TransferStatus, // Transfers are immediate in Stripe
      sourceType: params.sourceType ?? 'manual',
      runId: params.runId ?? null,
      payoutBatchId: params.payoutBatchId ?? null,
      sourceTransaction:
        typeof transfer.source_transaction === 'string'
          ? transfer.source_transaction
          : (transfer.source_transaction?.id ?? null),
      description: transfer.description,
      idempotencyKey: null,
      metadata: transfer.metadata as Record<string, unknown>,
      stripeMetadata: {
        balanceTransaction: transfer.balance_transaction,
        destinationPayment: transfer.destination_payment,
        reversals: transfer.reversals,
      },
      createdAt: new Date(transfer.created * 1000),
      updatedAt: new Date(),
    };
  }

  // ─────────────────────────────────────────────────────────────────────────────
  // Refunds
  // ─────────────────────────────────────────────────────────────────────────────

  async createRefund(params: CreateRefundParams): Promise<Refund> {
    const refundParams: Stripe.RefundCreateParams = {
      payment_intent: params.paymentIntentId,
      charge: params.chargeId,
      amount: params.amountMinor,
      reason: params.reason,
      metadata: {
        run_id: params.runId ?? '',
        ...params.metadata,
      },
    };

    const options: Stripe.RequestOptions = {};
    if (params.idempotencyKey) {
      options.idempotencyKey = params.idempotencyKey;
    }

    const refund = await this.stripe.refunds.create(refundParams, options);
    return this.mapRefund(refund);
  }

  private mapRefund(refund: Stripe.Refund): Refund {
    return {
      refundId: refund.id,
      paymentIntentId:
        typeof refund.payment_intent === 'string'
          ? refund.payment_intent
          : (refund.payment_intent?.id ?? null),
      chargeId: typeof refund.charge === 'string' ? refund.charge : (refund.charge?.id ?? null),
      amountMinor: refund.amount,
      currency: refund.currency.toUpperCase(),
      status: refund.status as 'pending' | 'succeeded' | 'failed' | 'canceled',
      reason: refund.reason,
      metadata: refund.metadata as Record<string, unknown>,
      createdAt: new Date(refund.created * 1000),
    };
  }

  // ─────────────────────────────────────────────────────────────────────────────
  // Webhook Verification
  // ─────────────────────────────────────────────────────────────────────────────

  constructWebhookEvent(
    payload: string | Buffer,
    signature: string,
    isConnect = false,
  ): Stripe.Event {
    const secret = isConnect
      ? (this.config.connectWebhookSecret ?? this.config.webhookSecret)
      : this.config.webhookSecret;

    return this.stripe.webhooks.constructEvent(payload, signature, secret);
  }

  // ─────────────────────────────────────────────────────────────────────────────
  // Utility Methods
  // ─────────────────────────────────────────────────────────────────────────────

  calculateApplicationFee(amountMinor: number, feePercent?: number): number {
    const percent = feePercent ?? this.config.applicationFeePercent;
    return Math.round(amountMinor * (percent / 100));
  }

  async getBalance(): Promise<Stripe.Balance> {
    return this.stripe.balance.retrieve();
  }

  async getConnectedAccountBalance(accountId: string): Promise<Stripe.Balance> {
    return this.stripe.balance.retrieve({
      stripeAccount: accountId,
    });
  }

  // ─────────────────────────────────────────────────────────────────────────────
  // Invoices
  // ─────────────────────────────────────────────────────────────────────────────

  async listInvoices(params: {
    customerId: string;
    limit?: number;
    startingAfter?: string;
    endingBefore?: string;
    status?: 'draft' | 'open' | 'paid' | 'uncollectible' | 'void';
  }): Promise<{
    invoices: Array<{
      invoiceId: string;
      invoiceNumber: string | null;
      customerId: string;
      subscriptionId: string | null;
      status: 'draft' | 'open' | 'paid' | 'uncollectible' | 'void';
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
      lineItems: Array<{
        id: string;
        description: string | null;
        amountMinor: number;
        currency: string;
        quantity: number;
        periodStart: Date;
        periodEnd: Date;
      }>;
      metadata: Record<string, unknown>;
      createdAt: Date;
    }>;
    hasMore: boolean;
  }> {
    const invoices = await this.stripe.invoices.list({
      customer: params.customerId,
      limit: params.limit ?? 25,
      starting_after: params.startingAfter,
      ending_before: params.endingBefore,
      status: params.status,
      expand: ['data.lines'],
    });

    return {
      invoices: invoices.data.map((inv) => {
        // Handle subscription field - can be string, object, or null in Stripe v20
        const sub = (inv as { subscription?: string | { id: string } | null }).subscription;
        const subscriptionId = typeof sub === 'string' ? sub : (sub?.id ?? null);

        // Handle tax field - may not exist on all invoice types
        const taxMinor = (inv as { tax?: number | null }).tax ?? 0;

        return {
          invoiceId: inv.id,
          invoiceNumber: inv.number,
          customerId: typeof inv.customer === 'string' ? inv.customer : (inv.customer?.id ?? ''),
          subscriptionId,
          status: inv.status as 'draft' | 'open' | 'paid' | 'uncollectible' | 'void',
          amountDueMinor: inv.amount_due,
          amountPaidMinor: inv.amount_paid,
          subtotalMinor: inv.subtotal,
          taxMinor,
          totalMinor: inv.total,
          currency: inv.currency.toUpperCase(),
          hostedInvoiceUrl: inv.hosted_invoice_url ?? null,
          invoicePdfUrl: inv.invoice_pdf ?? null,
          periodStart: new Date((inv.period_start ?? inv.created) * 1000),
          periodEnd: new Date((inv.period_end ?? inv.created) * 1000),
          dueDate: inv.due_date ? new Date(inv.due_date * 1000) : null,
          paidAt: inv.status_transitions?.paid_at
            ? new Date(inv.status_transitions.paid_at * 1000)
            : null,
          lineItems: (inv.lines?.data ?? []).map((line: Stripe.InvoiceLineItem) => ({
            id: line.id,
            description: line.description,
            amountMinor: line.amount,
            currency: line.currency.toUpperCase(),
            quantity: line.quantity ?? 1,
            periodStart: new Date((line.period?.start ?? inv.created) * 1000),
            periodEnd: new Date((line.period?.end ?? inv.created) * 1000),
          })),
          metadata: inv.metadata as Record<string, unknown>,
          createdAt: new Date(inv.created * 1000),
        };
      }),
      hasMore: invoices.has_more,
    };
  }

  async getUpcomingInvoice(customerId: string): Promise<{
    amountDueMinor: number;
    subtotalMinor: number;
    taxMinor: number;
    totalMinor: number;
    currency: string;
    periodStart: Date;
    periodEnd: Date;
    lineItems: Array<{
      id: string;
      description: string | null;
      amountMinor: number;
      currency: string;
      quantity: number;
      periodStart: Date;
      periodEnd: Date;
    }>;
  } | null> {
    try {
      // Stripe v20+: Use createPreview instead of retrieveUpcoming
      const inv = await this.stripe.invoices.createPreview({
        customer: customerId,
      });

      // Handle tax field which may not exist on preview invoices
      const taxMinor = (inv as { tax?: number | null }).tax ?? 0;

      return {
        amountDueMinor: inv.amount_due,
        subtotalMinor: inv.subtotal,
        taxMinor,
        totalMinor: inv.total,
        currency: inv.currency.toUpperCase(),
        periodStart: new Date((inv.period_start ?? Date.now() / 1000) * 1000),
        periodEnd: new Date((inv.period_end ?? Date.now() / 1000) * 1000),
        lineItems: (inv.lines?.data ?? []).map((line: Stripe.InvoiceLineItem) => ({
          id: line.id,
          description: line.description,
          amountMinor: line.amount,
          currency: line.currency.toUpperCase(),
          quantity: line.quantity ?? 1,
          periodStart: new Date((line.period?.start ?? Date.now() / 1000) * 1000),
          periodEnd: new Date((line.period?.end ?? Date.now() / 1000) * 1000),
        })),
      };
    } catch (error) {
      // Handle case where no upcoming invoice exists
      const stripeError = error as Stripe.errors.StripeError;
      if (stripeError.code === 'invoice_upcoming_none' || stripeError.code === 'resource_missing') {
        return null;
      }
      throw error;
    }
  }

  // ─────────────────────────────────────────────────────────────────────────────
  // Customer Portal
  // ─────────────────────────────────────────────────────────────────────────────

  async createPortalSession(params: {
    customerId: string;
    returnUrl: string;
    flowType?: 'payment_method_update' | 'subscription_cancel' | 'subscription_update';
    subscriptionId?: string;
  }): Promise<{
    sessionId: string;
    url: string;
    returnUrl: string;
    expiresAt: Date;
    createdAt: Date;
  }> {
    const sessionParams: Stripe.BillingPortal.SessionCreateParams = {
      customer: params.customerId,
      return_url: params.returnUrl,
    };

    // Add flow data if specified
    if (params.flowType) {
      const flowData: Stripe.BillingPortal.SessionCreateParams.FlowData = {
        type: params.flowType,
      };

      if (params.flowType === 'subscription_cancel' && params.subscriptionId) {
        flowData.subscription_cancel = {
          subscription: params.subscriptionId,
        };
      } else if (params.flowType === 'subscription_update' && params.subscriptionId) {
        flowData.subscription_update = {
          subscription: params.subscriptionId,
        };
      }

      sessionParams.flow_data = flowData;
    }

    const session = await this.stripe.billingPortal.sessions.create(sessionParams);

    return {
      sessionId: session.id,
      url: session.url,
      returnUrl: session.return_url ?? params.returnUrl,
      // Portal sessions don't have explicit expiry - use 1 hour from now
      expiresAt: new Date(Date.now() + 60 * 60 * 1000),
      createdAt: new Date(session.created * 1000),
    };
  }

  // ─────────────────────────────────────────────────────────────────────────────
  // Payment Methods
  // ─────────────────────────────────────────────────────────────────────────────

  async listPaymentMethods(customerId: string): Promise<
    Array<{
      paymentMethodId: string;
      customerId: string | null;
      type: string;
      card: {
        brand: string;
        last4: string;
        expMonth: number;
        expYear: number;
        fingerprint: string;
      } | null;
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
    }>
  > {
    const paymentMethods = await this.stripe.paymentMethods.list({
      customer: customerId,
      type: 'card',
    });

    // Get customer to determine default payment method
    const customer = (await this.stripe.customers.retrieve(customerId)) as Stripe.Customer;
    const defaultPmId =
      typeof customer.invoice_settings?.default_payment_method === 'string'
        ? customer.invoice_settings.default_payment_method
        : customer.invoice_settings?.default_payment_method?.id;

    return paymentMethods.data.map((pm) => ({
      paymentMethodId: pm.id,
      customerId: typeof pm.customer === 'string' ? pm.customer : (pm.customer?.id ?? null),
      type: pm.type,
      card: pm.card
        ? {
            brand: pm.card.brand,
            last4: pm.card.last4,
            expMonth: pm.card.exp_month,
            expYear: pm.card.exp_year,
            fingerprint: pm.card.fingerprint ?? '',
          }
        : null,
      billingDetails: {
        name: pm.billing_details.name,
        email: pm.billing_details.email,
        address: pm.billing_details.address
          ? {
              city: pm.billing_details.address.city,
              country: pm.billing_details.address.country,
              postalCode: pm.billing_details.address.postal_code,
            }
          : null,
      },
      isDefault: pm.id === defaultPmId,
      createdAt: new Date(pm.created * 1000),
    }));
  }

  /**
   * Get customer with extended information including default payment method.
   */
  async getCustomerExtended(customerId: string): Promise<{
    customerId: string;
    email: string | null;
    name: string | null;
    defaultPaymentMethodId: string | null;
  } | null> {
    try {
      const customer = (await this.stripe.customers.retrieve(customerId)) as Stripe.Customer;
      if (customer.deleted) return null;

      const defaultPm = customer.invoice_settings?.default_payment_method;
      const defaultPaymentMethodId =
        typeof defaultPm === 'string' ? defaultPm : (defaultPm?.id ?? null);

      return {
        customerId: customer.id,
        email: customer.email ?? null,
        name: customer.name ?? null,
        defaultPaymentMethodId,
      };
    } catch (error) {
      if ((error as Stripe.errors.StripeError).code === 'resource_missing') {
        return null;
      }
      throw error;
    }
  }
}
