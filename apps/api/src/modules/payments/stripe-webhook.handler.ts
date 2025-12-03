import { Injectable, Logger } from '@nestjs/common';
import type Stripe from 'stripe';

import { HostingCreditsService } from '../ledger/hosting-credits.service';
import { LedgerService } from '../ledger/ledger.service';
import { RunsRepository } from '../runs/repositories/runs.repository';
import { StripeProvider } from './providers/stripe.provider';
import { PaymentsRepository } from './repositories/payments.repository';
import type { StripeWebhookEvent } from './types/payment.types';

/**
 * Stripe Webhook Handler
 *
 * Processes incoming Stripe webhook events with:
 * - Signature verification
 * - Idempotent processing (events are stored and deduplicated)
 * - Retry handling for failed events
 *
 * Supported event types:
 * - payment_intent.succeeded: Record payment in ledger
 * - payment_intent.payment_failed: Mark payment as failed
 * - checkout.session.completed: Process successful checkout
 * - customer.subscription.created/updated/deleted: Sync subscription state
 * - account.updated: Update connected account status
 * - transfer.created: Record transfer in DB
 */
@Injectable()
export class StripeWebhookHandler {
  private readonly logger = new Logger(StripeWebhookHandler.name);

  constructor(
    private readonly stripe: StripeProvider,
    private readonly repository: PaymentsRepository,
    private readonly runsRepository: RunsRepository,
    private readonly ledger: LedgerService,
    private readonly hostingCredits: HostingCreditsService,
  ) {}

  /**
   * Process a webhook event from Stripe.
   *
   * @param payload - Raw request body as string
   * @param signature - Stripe-Signature header
   * @param isConnect - Whether this is a Connect webhook
   */
  async handleWebhook(
    payload: string | Buffer,
    signature: string,
    isConnect = false,
  ): Promise<{ received: boolean; processed: boolean; eventId?: string }> {
    // Verify signature and construct event
    let event: Stripe.Event;
    try {
      event = this.stripe.constructWebhookEvent(payload, signature, isConnect);
    } catch (error) {
      this.logger.error(
        { err: error },
        'Webhook signature verification failed',
      );
      throw error;
    }

    // Check if already processed (idempotency)
    const webhookEvent: StripeWebhookEvent = {
      eventId: event.id,
      eventType: event.type,
      apiVersion: event.api_version ?? null,
      processed: false,
      processedAt: null,
      processingError: null,
      retryCount: 0,
      data: event.data as unknown as Record<string, unknown>,
      livemode: event.livemode,
      createdAt: new Date(event.created * 1000),
    };

    const isNew = await this.repository.insertWebhookEvent(webhookEvent);
    if (!isNew) {
      this.logger.log(`Webhook event ${event.id} already processed (duplicate)`);
      return { received: true, processed: true, eventId: event.id };
    }

    // Process the event
    try {
      await this.processEvent(event);
      await this.repository.markWebhookEventProcessed(event.id);

      this.logger.log(`Webhook event ${event.id} (${event.type}) processed successfully`);
      return { received: true, processed: true, eventId: event.id };
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : 'Unknown error';
      await this.repository.markWebhookEventProcessed(event.id, errorMessage);

      this.logger.error(
        { err: error, eventId: event.id, eventType: event.type },
        'Webhook event processing failed',
      );

      // Don't throw - Stripe will retry
      return { received: true, processed: false, eventId: event.id };
    }
  }

  private async processEvent(event: Stripe.Event): Promise<void> {
    switch (event.type) {
      // ─────────────────────────────────────────────────────────────────────
      // Payment Intents
      // ─────────────────────────────────────────────────────────────────────
      case 'payment_intent.succeeded':
        await this.handlePaymentIntentSucceeded(event.data.object as Stripe.PaymentIntent);
        break;

      case 'payment_intent.payment_failed':
        await this.handlePaymentIntentFailed(event.data.object as Stripe.PaymentIntent);
        break;

      case 'payment_intent.canceled':
        await this.handlePaymentIntentCanceled(event.data.object as Stripe.PaymentIntent);
        break;

      // ─────────────────────────────────────────────────────────────────────
      // Checkout Sessions
      // ─────────────────────────────────────────────────────────────────────
      case 'checkout.session.completed':
        await this.handleCheckoutCompleted(event.data.object as Stripe.Checkout.Session);
        break;

      case 'checkout.session.expired':
        await this.handleCheckoutExpired(event.data.object as Stripe.Checkout.Session);
        break;

      // ─────────────────────────────────────────────────────────────────────
      // Subscriptions
      // ─────────────────────────────────────────────────────────────────────
      case 'customer.subscription.created':
      case 'customer.subscription.updated':
        await this.handleSubscriptionUpdated(event.data.object as Stripe.Subscription);
        break;

      case 'customer.subscription.deleted':
        await this.handleSubscriptionDeleted(event.data.object as Stripe.Subscription);
        break;

      // ─────────────────────────────────────────────────────────────────────
      // Invoices
      // ─────────────────────────────────────────────────────────────────────
      case 'invoice.paid':
        await this.handleInvoicePaid(event.data.object as Stripe.Invoice);
        break;

      case 'invoice.payment_failed':
        await this.handleInvoicePaymentFailed(event.data.object as Stripe.Invoice);
        break;

      // ─────────────────────────────────────────────────────────────────────
      // Connected Accounts
      // ─────────────────────────────────────────────────────────────────────
      case 'account.updated':
        await this.handleAccountUpdated(event.data.object as Stripe.Account);
        break;

      // ─────────────────────────────────────────────────────────────────────
      // Transfers
      // ─────────────────────────────────────────────────────────────────────
      case 'transfer.created':
        await this.handleTransferCreated(event.data.object as Stripe.Transfer);
        break;

      // ─────────────────────────────────────────────────────────────────────
      // Refunds
      // ─────────────────────────────────────────────────────────────────────
      case 'charge.refunded':
        await this.handleChargeRefunded(event.data.object as Stripe.Charge);
        break;

      default:
        this.logger.debug(`Unhandled webhook event type: ${event.type}`);
    }
  }

  // ─────────────────────────────────────────────────────────────────────────────
  // Event Handlers
  // ─────────────────────────────────────────────────────────────────────────────

  private async handlePaymentIntentSucceeded(intent: Stripe.PaymentIntent): Promise<void> {
    const tenantId = intent.metadata?.tenant_id;
    const runId = intent.metadata?.run_id;
    const paymentType = intent.metadata?.type;

    if (!tenantId) {
      this.logger.warn(`Payment intent ${intent.id} missing tenant_id metadata`);
      return;
    }

    // Update payment intent status in DB
    await this.repository.upsertPaymentIntent({
      paymentIntentId: intent.id,
      customerId: typeof intent.customer === 'string' ? intent.customer : intent.customer?.id ?? null,
      tenantId,
      amountMinor: intent.amount,
      currency: intent.currency.toUpperCase(),
      status: 'succeeded',
      runId: runId || null,
      installId: intent.metadata?.install_id || null,
      subscriptionId: null,
      captureMethod: intent.capture_method as 'automatic' | 'manual',
      applicationFeeMinor: intent.application_fee_amount ?? 0,
      transferData: intent.transfer_data
        ? {
            destination:
              typeof intent.transfer_data.destination === 'string'
                ? intent.transfer_data.destination
                : intent.transfer_data.destination?.id ?? '',
            amount: intent.transfer_data.amount ?? undefined,
          }
        : null,
      description: intent.description,
      idempotencyKey: null,
      metadata: intent.metadata as Record<string, unknown>,
      stripeMetadata: {
        latestCharge: intent.latest_charge,
        paymentMethod: intent.payment_method,
      },
      createdAt: new Date(intent.created * 1000),
      updatedAt: new Date(),
    });

    // ─────────────────────────────────────────────────────────────────────────
    // Credits Top-Up Flow
    // ─────────────────────────────────────────────────────────────────────────
    // For credits_topup payments, credit the tenant's balance account with the
    // total credits (base amount + bonus). The bonus is stored in metadata.
    if (paymentType === 'credits_topup') {
      // Metadata keys are snake_case as set by CreditsController
      const totalCreditsMinor = parseInt(intent.metadata?.total_credits_minor ?? String(intent.amount), 10);
      const bonusMinor = parseInt(intent.metadata?.bonus_minor ?? '0', 10);
      const packageId = intent.metadata?.package_id ?? 'custom';

      // Record cash asset debit (what Stripe received - base amount only)
      await this.ledger.recordPosting([
        {
          account_id: 'asset:cash:stripe',
          account_type: 'asset',
          direction: 'debit',
          minor: intent.amount, // Base amount charged
          currency: intent.currency.toUpperCase(),
          description: `Credits purchase ${intent.id}`,
          idempotency_key: `ledger_${intent.id}_cash_debit`,
          metadata: {
            paymentIntentId: intent.id,
            tenantId,
            type: 'credits_topup',
            packageId,
          },
        },
        // Credit tenant balance with TOTAL credits (including bonus)
        {
          account_id: `balance:tenant:${tenantId}`,
          account_type: 'liability',
          direction: 'credit',
          minor: totalCreditsMinor,
          currency: intent.currency.toUpperCase(),
          description: bonusMinor > 0
            ? `Credits top-up: $${(intent.amount / 100).toFixed(2)} + $${(bonusMinor / 100).toFixed(2)} bonus`
            : `Credits top-up: $${(intent.amount / 100).toFixed(2)}`,
          idempotency_key: `ledger_${intent.id}_balance_credit`,
          metadata: {
            paymentIntentId: intent.id,
            tenantId,
            type: 'credits_topup',
            packageId,
            baseAmountMinor: intent.amount,
            bonusMinor,
            totalCreditsMinor,
          },
        },
      ]);

      // If there's a bonus, record it as a promotional credit (platform expense)
      if (bonusMinor > 0) {
        await this.ledger.recordPosting([
          {
            account_id: 'expense:promotions',
            account_type: 'expense',
            direction: 'debit',
            minor: bonusMinor,
            currency: intent.currency.toUpperCase(),
            description: `Promotional credits bonus for ${packageId} package`,
            idempotency_key: `ledger_${intent.id}_promo_expense`,
            metadata: {
              paymentIntentId: intent.id,
              tenantId,
              type: 'credits_bonus',
              packageId,
            },
          },
          {
            account_id: 'liability:promotional_credits',
            account_type: 'liability',
            direction: 'credit',
            minor: bonusMinor,
            currency: intent.currency.toUpperCase(),
            description: `Promotional credits issued for ${packageId} package`,
            idempotency_key: `ledger_${intent.id}_promo_liability`,
            metadata: {
              paymentIntentId: intent.id,
              tenantId,
              type: 'credits_bonus',
              packageId,
            },
          },
        ]);
      }

      this.logger.log(
        `Credits top-up ${intent.id} succeeded: $${(intent.amount / 100).toFixed(2)} paid, ` +
        `$${(totalCreditsMinor / 100).toFixed(2)} credited to tenant ${tenantId}`,
      );
      return;
    }

    // ─────────────────────────────────────────────────────────────────────────
    // Hosting Credits Top-Up Flow (for builders)
    // ─────────────────────────────────────────────────────────────────────────
    // For hosting_credits_topup payments, credit the builder's hosting account.
    // This is separate from the tenant balance and is used for L2/L3 execution costs.
    if (paymentType === 'hosting_credits_topup') {
      const builderTenantId = intent.metadata?.builder_tenant_id ?? tenantId;
      const totalCreditsMinor = parseInt(intent.metadata?.total_credits_minor ?? String(intent.amount), 10);
      const bonusMinor = parseInt(intent.metadata?.bonus_minor ?? '0', 10);
      const packageId = intent.metadata?.package_id ?? 'custom';

      // Use the HostingCreditsService to record the top-up
      await this.hostingCredits.recordTopUp({
        builderTenantId,
        amountMinor: totalCreditsMinor, // Total including bonus
        currency: intent.currency.toUpperCase(),
        paymentIntentId: intent.id,
        metadata: {
          type: 'hosting_credits_topup',
          packageId,
          baseAmountMinor: intent.amount,
          bonusMinor,
        },
      });

      // If there's a bonus, record it separately as a promotional expense
      if (bonusMinor > 0) {
        await this.ledger.recordPosting([
          {
            account_id: 'expense:promotions:hosting',
            account_type: 'expense',
            direction: 'debit',
            minor: bonusMinor,
            currency: intent.currency.toUpperCase(),
            description: `Hosting credits bonus for ${packageId} package`,
            idempotency_key: `ledger_${intent.id}_hosting_promo_expense`,
            metadata: {
              paymentIntentId: intent.id,
              builderTenantId,
              type: 'hosting_credits_bonus',
              packageId,
            },
          },
          {
            account_id: 'liability:promotional_hosting_credits',
            account_type: 'liability',
            direction: 'credit',
            minor: bonusMinor,
            currency: intent.currency.toUpperCase(),
            description: `Promotional hosting credits issued for ${packageId} package`,
            idempotency_key: `ledger_${intent.id}_hosting_promo_liability`,
            metadata: {
              paymentIntentId: intent.id,
              builderTenantId,
              type: 'hosting_credits_bonus',
              packageId,
            },
          },
        ]);
      }

      this.logger.log(
        `Hosting credits top-up ${intent.id} succeeded: $${(intent.amount / 100).toFixed(2)} paid, ` +
        `$${(totalCreditsMinor / 100).toFixed(2)} credited to builder ${builderTenantId}`,
      );
      return;
    }

    // ─────────────────────────────────────────────────────────────────────────
    // Standard Payment Flow (per-run or other payments)
    // ─────────────────────────────────────────────────────────────────────────
    await this.ledger.recordPosting([
      {
        run_id: runId || undefined,
        account_id: 'asset:cash:stripe',
        account_type: 'asset',
        direction: 'debit',
        minor: intent.amount,
        currency: intent.currency.toUpperCase(),
        description: `Payment capture ${intent.id}`,
        idempotency_key: `ledger_${intent.id}_debit`,
        metadata: { paymentIntentId: intent.id, tenantId },
      },
      {
        run_id: runId || undefined,
        account_id: runId ? `balance:tenant:${tenantId}` : `balance:tenant:${tenantId}`,
        account_type: 'liability',
        direction: 'credit',
        minor: intent.amount,
        currency: intent.currency.toUpperCase(),
        description: runId
          ? `Payment received for run ${runId}`
          : `Payment received ${intent.id}`,
        idempotency_key: `ledger_${intent.id}_credit`,
        metadata: { paymentIntentId: intent.id, tenantId },
      },
    ]);

    this.logger.log(`Payment intent ${intent.id} succeeded: ${intent.amount} ${intent.currency}`);
  }

  private async handlePaymentIntentFailed(intent: Stripe.PaymentIntent): Promise<void> {
    const tenantId = intent.metadata?.tenant_id ?? '';

    await this.repository.upsertPaymentIntent({
      paymentIntentId: intent.id,
      customerId: typeof intent.customer === 'string' ? intent.customer : null,
      tenantId,
      amountMinor: intent.amount,
      currency: intent.currency.toUpperCase(),
      status: 'canceled',
      runId: intent.metadata?.run_id || null,
      installId: intent.metadata?.install_id || null,
      subscriptionId: null,
      captureMethod: intent.capture_method as 'automatic' | 'manual',
      applicationFeeMinor: 0,
      transferData: null,
      description: intent.description,
      idempotencyKey: null,
      metadata: intent.metadata as Record<string, unknown>,
      stripeMetadata: {
        lastPaymentError: intent.last_payment_error,
      },
      createdAt: new Date(intent.created * 1000),
      updatedAt: new Date(),
    });

    this.logger.log(`Payment intent ${intent.id} failed`);
  }

  private async handlePaymentIntentCanceled(intent: Stripe.PaymentIntent): Promise<void> {
    await this.handlePaymentIntentFailed(intent);
    this.logger.log(`Payment intent ${intent.id} canceled`);
  }

  private async handleCheckoutCompleted(session: Stripe.Checkout.Session): Promise<void> {
    const tenantId = session.metadata?.tenant_id;
    if (!tenantId) {
      this.logger.warn(`Checkout session ${session.id} missing tenant_id metadata`);
      return;
    }

    // If this was a subscription checkout, the subscription webhook will handle it
    if (session.mode === 'subscription') {
      this.logger.log(`Checkout session ${session.id} completed (subscription mode)`);
      return;
    }

    // For payment mode, the payment_intent.succeeded webhook handles ledger
    this.logger.log(
      `Checkout session ${session.id} completed: ${session.amount_total} ${session.currency}`,
    );
  }

  private async handleCheckoutExpired(session: Stripe.Checkout.Session): Promise<void> {
    this.logger.log(`Checkout session ${session.id} expired`);
  }

  private async handleSubscriptionUpdated(subscription: Stripe.Subscription): Promise<void> {
    const tenantId = subscription.metadata?.tenant_id ?? '';
    const customerId =
      typeof subscription.customer === 'string'
        ? subscription.customer
        : subscription.customer.id;

    const priceId = subscription.items.data[0]?.price.id ?? '';
    const productId =
      typeof subscription.items.data[0]?.price.product === 'string'
        ? subscription.items.data[0].price.product
        : subscription.items.data[0]?.price.product?.id ?? null;

    // Access billing period from the subscription object (API version compatibility)
    const sub = subscription as any;
    const currentPeriodStart = sub.current_period_start ?? sub.billing_cycle_anchor ?? Date.now() / 1000;
    const currentPeriodEnd = sub.current_period_end ?? (currentPeriodStart + 30 * 24 * 60 * 60);

    await this.repository.upsertSubscription({
      subscriptionId: subscription.id,
      customerId,
      tenantId,
      status: subscription.status as any,
      priceId,
      productId,
      currentPeriodStart: new Date(currentPeriodStart * 1000),
      currentPeriodEnd: new Date(currentPeriodEnd * 1000),
      cancelAtPeriodEnd: subscription.cancel_at_period_end,
      canceledAt: subscription.canceled_at ? new Date(subscription.canceled_at * 1000) : null,
      endedAt: subscription.ended_at ? new Date(subscription.ended_at * 1000) : null,
      trialStart: subscription.trial_start ? new Date(subscription.trial_start * 1000) : null,
      trialEnd: subscription.trial_end ? new Date(subscription.trial_end * 1000) : null,
      creditsIncluded: 0, // Set based on product configuration
      creditsRemaining: 0, // Managed by our system
      metadata: subscription.metadata as Record<string, unknown>,
      stripeMetadata: {
        latestInvoice: subscription.latest_invoice,
        defaultPaymentMethod: subscription.default_payment_method,
      },
      createdAt: new Date(subscription.created * 1000),
      updatedAt: new Date(),
    });

    this.logger.log(`Subscription ${subscription.id} updated: status=${subscription.status}`);
  }

  private async handleSubscriptionDeleted(subscription: Stripe.Subscription): Promise<void> {
    await this.handleSubscriptionUpdated(subscription);
    this.logger.log(`Subscription ${subscription.id} deleted`);
  }

  private async handleInvoicePaid(invoice: Stripe.Invoice): Promise<void> {
    const inv = invoice as any;
    const subscriptionId =
      typeof inv.subscription === 'string'
        ? inv.subscription
        : inv.subscription?.id;

    if (!subscriptionId) {
      return;
    }

    // Replenish credits for the subscription
    const subscription = await this.repository.findSubscriptionById(subscriptionId);
    if (subscription) {
      // Reset credits to included amount
      await this.repository.upsertSubscription({
        ...subscription,
        creditsRemaining: subscription.creditsIncluded,
        updatedAt: new Date(),
      });

      this.logger.log(
        `Invoice ${invoice.id} paid - replenished ${subscription.creditsIncluded} credits`,
      );
    }
  }

  private async handleInvoicePaymentFailed(invoice: Stripe.Invoice): Promise<void> {
    const inv = invoice as any;
    this.logger.warn(
      `Invoice ${invoice.id} payment failed for subscription ${inv.subscription}`,
    );
    // Subscription status will be updated by subscription.updated webhook
  }

  private async handleAccountUpdated(account: Stripe.Account): Promise<void> {
    const userId = account.metadata?.user_id ?? '';
    const tenantId = account.metadata?.tenant_id ?? '';
    const acct = account as any;

    if (!userId) {
      this.logger.warn(`Connected account ${account.id} missing user_id metadata`);
      return;
    }

    await this.repository.upsertConnectedAccount({
      accountId: account.id,
      userId,
      tenantId,
      accountType: (account.type as any) ?? 'express',
      businessType: account.business_type as any,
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
      createdAt: new Date((acct.created ?? Date.now() / 1000) * 1000),
      updatedAt: new Date(),
    });

    this.logger.log(
      `Connected account ${account.id} updated: ` +
        `charges=${account.charges_enabled}, payouts=${account.payouts_enabled}`,
    );
  }

  private async handleTransferCreated(transfer: Stripe.Transfer): Promise<void> {
    const runId = transfer.metadata?.run_id;
    const destinationId =
      typeof transfer.destination === 'string'
        ? transfer.destination
        : transfer.destination?.id ?? '';

    await this.repository.insertTransfer({
      transferId: transfer.id,
      destinationAccountId: destinationId,
      amountMinor: transfer.amount,
      currency: transfer.currency.toUpperCase(),
      status: 'paid',
      sourceType: (transfer.metadata?.source_type as any) ?? 'manual',
      runId: runId || null,
      payoutBatchId: transfer.metadata?.payout_batch_id || null,
      sourceTransaction:
        typeof transfer.source_transaction === 'string'
          ? transfer.source_transaction
          : transfer.source_transaction?.id ?? null,
      description: transfer.description,
      idempotencyKey: null,
      metadata: transfer.metadata as Record<string, unknown>,
      stripeMetadata: {
        balanceTransaction: transfer.balance_transaction,
        destinationPayment: transfer.destination_payment,
      },
      createdAt: new Date(transfer.created * 1000),
      updatedAt: new Date(),
    });

    this.logger.log(`Transfer ${transfer.id} created: ${transfer.amount} to ${destinationId}`);
  }

  private async handleChargeRefunded(charge: Stripe.Charge): Promise<void> {
    const amountRefunded = charge.amount_refunded;
    const paymentIntentId =
      typeof charge.payment_intent === 'string'
        ? charge.payment_intent
        : charge.payment_intent?.id;

    if (!paymentIntentId) {
      return;
    }

    // Update payment intent with refund info
    const intent = await this.repository.findPaymentIntentById(paymentIntentId);
    if (intent) {
      await this.repository.upsertPaymentIntent({
        ...intent,
        stripeMetadata: {
          ...intent.stripeMetadata,
          amountRefunded,
          refunded: charge.refunded,
        },
        updatedAt: new Date(),
      });
    }

    this.logger.log(`Charge ${charge.id} refunded: ${amountRefunded}`);
  }
}
