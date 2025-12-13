import { Inject, Injectable, Logger } from '@nestjs/common';
import type { Kysely, Transaction } from 'kysely';
import { sql } from 'kysely';

import { AppControlDatabase, CONTROL_DB_KYSELY } from '../../../database';
import type {
  PaymentIntent,
  PayoutBatch,
  PublisherBalance,
  StripeConnectedAccount,
  StripeCustomer,
  StripeTransfer,
  StripeWebhookEvent,
  Subscription,
} from '../types/payment.types';

type TransactionOrDb = Transaction<AppControlDatabase> | Kysely<AppControlDatabase>;

/**
 * PaymentsRepository
 *
 * Data access layer for all Stripe-related tables.
 * Handles CRUD operations for:
 * - Customers
 * - Connected accounts
 * - Payment intents
 * - Subscriptions
 * - Transfers
 * - Webhook events
 * - Publisher balances
 */
@Injectable()
export class PaymentsRepository {
  private readonly logger = new Logger(PaymentsRepository.name);

  constructor(
    @Inject(CONTROL_DB_KYSELY)
    private readonly db: Kysely<AppControlDatabase>,
  ) {}

  // ─────────────────────────────────────────────────────────────────────────────
  // Customers
  // ─────────────────────────────────────────────────────────────────────────────

  async upsertCustomer(
    customer: StripeCustomer,
    trx?: TransactionOrDb,
  ): Promise<void> {
    const db = trx ?? this.db;
    await db
      .insertInto('stripe_customers' as any)
      .values({
        customer_id: customer.customerId,
        tenant_id: customer.tenantId,
        email: customer.email,
        name: customer.name,
        metadata: customer.metadata,
        created_at: customer.createdAt,
        updated_at: customer.updatedAt,
      })
      .onConflict((oc) =>
        oc.column('customer_id').doUpdateSet({
          email: customer.email,
          name: customer.name,
          metadata: customer.metadata,
          updated_at: new Date(),
        }),
      )
      .execute();
  }

  async findCustomerByTenant(tenantId: string): Promise<StripeCustomer | null> {
    const row = await this.db
      .selectFrom('stripe_customers' as any)
      .selectAll()
      .where('tenant_id', '=', tenantId)
      .executeTakeFirst();

    return row ? this.mapCustomerRow(row) : null;
  }

  /**
   * Alias for findCustomerByTenant - used by BillingService
   */
  async getCustomerByTenantId(tenantId: string): Promise<{ customerId: string } | null> {
    const customer = await this.findCustomerByTenant(tenantId);
    return customer ? { customerId: customer.customerId } : null;
  }

  /**
   * Save a new customer record
   */
  async saveCustomer(params: {
    customerId: string;
    tenantId: string;
    email?: string | null;
    name?: string | null;
  }): Promise<void> {
    const now = new Date();
    await this.upsertCustomer({
      customerId: params.customerId,
      tenantId: params.tenantId,
      email: params.email ?? null,
      name: params.name ?? null,
      // defaultPaymentMethodId is not stored in DB - it's retrieved from Stripe dynamically
      defaultPaymentMethodId: null,
      metadata: {},
      createdAt: now,
      updatedAt: now,
    });
  }

  /**
   * Get active subscription for a tenant - used by BillingService
   */
  async getActiveSubscription(tenantId: string): Promise<{ subscriptionId: string } | null> {
    const subscription = await this.findActiveSubscriptionByTenant(tenantId);
    return subscription ? { subscriptionId: subscription.subscriptionId } : null;
  }

  async findCustomerById(customerId: string): Promise<StripeCustomer | null> {
    const row = await this.db
      .selectFrom('stripe_customers' as any)
      .selectAll()
      .where('customer_id', '=', customerId)
      .executeTakeFirst();

    return row ? this.mapCustomerRow(row) : null;
  }

  private mapCustomerRow(row: any): StripeCustomer {
    return {
      customerId: row.customer_id,
      tenantId: row.tenant_id,
      email: row.email,
      name: row.name,
      // defaultPaymentMethodId is not stored in DB - use Stripe API to get current value
      defaultPaymentMethodId: null,
      metadata: row.metadata ?? {},
      createdAt: new Date(row.created_at),
      updatedAt: new Date(row.updated_at),
    };
  }

  // ─────────────────────────────────────────────────────────────────────────────
  // Connected Accounts
  // ─────────────────────────────────────────────────────────────────────────────

  async upsertConnectedAccount(
    account: StripeConnectedAccount,
    trx?: TransactionOrDb,
  ): Promise<void> {
    const db = trx ?? this.db;
    await db
      .insertInto('stripe_connected_accounts' as any)
      .values({
        account_id: account.accountId,
        user_id: account.userId,
        tenant_id: account.tenantId,
        account_type: account.accountType,
        business_type: account.businessType,
        charges_enabled: account.chargesEnabled,
        payouts_enabled: account.payoutsEnabled,
        details_submitted: account.detailsSubmitted,
        onboarding_complete: account.onboardingComplete,
        requirements_currently_due: account.requirementsCurrentlyDue,
        requirements_eventually_due: account.requirementsEventuallyDue,
        requirements_disabled_reason: account.requirementsDisabledReason,
        default_currency: account.defaultCurrency,
        payout_schedule: account.payoutSchedule,
        email: account.email,
        country: account.country,
        metadata: account.metadata,
        created_at: account.createdAt,
        updated_at: account.updatedAt,
      })
      .onConflict((oc) =>
        oc.column('account_id').doUpdateSet({
          charges_enabled: account.chargesEnabled,
          payouts_enabled: account.payoutsEnabled,
          details_submitted: account.detailsSubmitted,
          onboarding_complete: account.onboardingComplete,
          requirements_currently_due: account.requirementsCurrentlyDue,
          requirements_eventually_due: account.requirementsEventuallyDue,
          requirements_disabled_reason: account.requirementsDisabledReason,
          default_currency: account.defaultCurrency,
          payout_schedule: account.payoutSchedule,
          email: account.email,
          country: account.country,
          metadata: account.metadata,
          updated_at: new Date(),
        }),
      )
      .execute();
  }

  async findConnectedAccountByUser(userId: string): Promise<StripeConnectedAccount | null> {
    const row = await this.db
      .selectFrom('stripe_connected_accounts' as any)
      .selectAll()
      .where('user_id', '=', userId)
      .executeTakeFirst();

    return row ? this.mapConnectedAccountRow(row) : null;
  }

  async findConnectedAccountById(accountId: string): Promise<StripeConnectedAccount | null> {
    const row = await this.db
      .selectFrom('stripe_connected_accounts' as any)
      .selectAll()
      .where('account_id', '=', accountId)
      .executeTakeFirst();

    return row ? this.mapConnectedAccountRow(row) : null;
  }

  async findConnectedAccountsByOnboardingStatus(
    onboardingComplete: boolean,
  ): Promise<StripeConnectedAccount[]> {
    const rows = await this.db
      .selectFrom('stripe_connected_accounts' as any)
      .selectAll()
      .where('onboarding_complete', '=', onboardingComplete)
      .execute();

    return rows.map((row) => this.mapConnectedAccountRow(row));
  }

  private mapConnectedAccountRow(row: any): StripeConnectedAccount {
    return {
      accountId: row.account_id,
      userId: row.user_id,
      tenantId: row.tenant_id,
      accountType: row.account_type,
      businessType: row.business_type,
      chargesEnabled: row.charges_enabled,
      payoutsEnabled: row.payouts_enabled,
      detailsSubmitted: row.details_submitted,
      onboardingComplete: row.onboarding_complete,
      requirementsCurrentlyDue: row.requirements_currently_due ?? [],
      requirementsEventuallyDue: row.requirements_eventually_due ?? [],
      requirementsDisabledReason: row.requirements_disabled_reason,
      defaultCurrency: row.default_currency,
      payoutSchedule: row.payout_schedule ?? { interval: 'daily' },
      email: row.email,
      country: row.country,
      metadata: row.metadata ?? {},
      createdAt: new Date(row.created_at),
      updatedAt: new Date(row.updated_at),
    };
  }

  // ─────────────────────────────────────────────────────────────────────────────
  // Payment Intents
  // ─────────────────────────────────────────────────────────────────────────────

  async upsertPaymentIntent(
    intent: PaymentIntent,
    trx?: TransactionOrDb,
  ): Promise<void> {
    const db = trx ?? this.db;
    await db
      .insertInto('payment_intents' as any)
      .values({
        payment_intent_id: intent.paymentIntentId,
        customer_id: intent.customerId,
        tenant_id: intent.tenantId,
        amount_minor: intent.amountMinor,
        currency: intent.currency,
        status: intent.status,
        run_id: intent.runId,
        install_id: intent.installId,
        subscription_id: intent.subscriptionId,
        capture_method: intent.captureMethod,
        application_fee_minor: intent.applicationFeeMinor,
        transfer_data: intent.transferData,
        description: intent.description,
        idempotency_key: intent.idempotencyKey,
        metadata: intent.metadata,
        stripe_metadata: intent.stripeMetadata,
        created_at: intent.createdAt,
        updated_at: intent.updatedAt,
      })
      .onConflict((oc) =>
        oc.column('payment_intent_id').doUpdateSet({
          status: intent.status,
          stripe_metadata: intent.stripeMetadata,
          updated_at: new Date(),
        }),
      )
      .execute();
  }

  async findPaymentIntentById(paymentIntentId: string): Promise<PaymentIntent | null> {
    const row = await this.db
      .selectFrom('payment_intents' as any)
      .selectAll()
      .where('payment_intent_id', '=', paymentIntentId)
      .executeTakeFirst();

    return row ? this.mapPaymentIntentRow(row) : null;
  }

  async findPaymentIntentByRun(runId: string): Promise<PaymentIntent | null> {
    const row = await this.db
      .selectFrom('payment_intents' as any)
      .selectAll()
      .where('run_id', '=', runId)
      .executeTakeFirst();

    return row ? this.mapPaymentIntentRow(row) : null;
  }

  async findSucceededPaymentIntentByRun(runId: string): Promise<PaymentIntent | null> {
    const row = await this.db
      .selectFrom('payment_intents' as any)
      .selectAll()
      .where('run_id', '=', runId)
      .where('status', '=', 'succeeded')
      .orderBy('created_at', 'desc')
      .executeTakeFirst();

    return row ? this.mapPaymentIntentRow(row) : null;
  }

  async findPaymentIntentsByTenant(
    tenantId: string,
    limit = 100,
  ): Promise<PaymentIntent[]> {
    const rows = await this.db
      .selectFrom('payment_intents' as any)
      .selectAll()
      .where('tenant_id', '=', tenantId)
      .orderBy('created_at', 'desc')
      .limit(limit)
      .execute();

    return rows.map((row) => this.mapPaymentIntentRow(row));
  }

  private mapPaymentIntentRow(row: any): PaymentIntent {
    return {
      paymentIntentId: row.payment_intent_id,
      customerId: row.customer_id,
      tenantId: row.tenant_id,
      amountMinor: Number(row.amount_minor),
      currency: row.currency,
      status: row.status,
      runId: row.run_id,
      installId: row.install_id,
      subscriptionId: row.subscription_id,
      captureMethod: row.capture_method,
      applicationFeeMinor: Number(row.application_fee_minor),
      transferData: row.transfer_data,
      description: row.description,
      idempotencyKey: row.idempotency_key,
      metadata: row.metadata ?? {},
      stripeMetadata: row.stripe_metadata ?? {},
      createdAt: new Date(row.created_at),
      updatedAt: new Date(row.updated_at),
    };
  }

  // ─────────────────────────────────────────────────────────────────────────────
  // Subscriptions
  // ─────────────────────────────────────────────────────────────────────────────

  async upsertSubscription(
    subscription: Subscription,
    trx?: TransactionOrDb,
  ): Promise<void> {
    const db = trx ?? this.db;
    await db
      .insertInto('subscriptions' as any)
      .values({
        subscription_id: subscription.subscriptionId,
        customer_id: subscription.customerId,
        tenant_id: subscription.tenantId,
        status: subscription.status,
        price_id: subscription.priceId,
        product_id: subscription.productId,
        current_period_start: subscription.currentPeriodStart,
        current_period_end: subscription.currentPeriodEnd,
        cancel_at_period_end: subscription.cancelAtPeriodEnd,
        canceled_at: subscription.canceledAt,
        ended_at: subscription.endedAt,
        trial_start: subscription.trialStart,
        trial_end: subscription.trialEnd,
        credits_included: subscription.creditsIncluded,
        credits_remaining: subscription.creditsRemaining,
        metadata: subscription.metadata,
        stripe_metadata: subscription.stripeMetadata,
        created_at: subscription.createdAt,
        updated_at: subscription.updatedAt,
      })
      .onConflict((oc) =>
        oc.column('subscription_id').doUpdateSet({
          status: subscription.status,
          current_period_start: subscription.currentPeriodStart,
          current_period_end: subscription.currentPeriodEnd,
          cancel_at_period_end: subscription.cancelAtPeriodEnd,
          canceled_at: subscription.canceledAt,
          ended_at: subscription.endedAt,
          credits_remaining: subscription.creditsRemaining,
          stripe_metadata: subscription.stripeMetadata,
          updated_at: new Date(),
        }),
      )
      .execute();
  }

  async findSubscriptionById(subscriptionId: string): Promise<Subscription | null> {
    const row = await this.db
      .selectFrom('subscriptions' as any)
      .selectAll()
      .where('subscription_id', '=', subscriptionId)
      .executeTakeFirst();

    return row ? this.mapSubscriptionRow(row) : null;
  }

  async findActiveSubscriptionByTenant(tenantId: string): Promise<Subscription | null> {
    const row = await this.db
      .selectFrom('subscriptions' as any)
      .selectAll()
      .where('tenant_id', '=', tenantId)
      .where('status', 'in', ['active', 'trialing'])
      .orderBy('created_at', 'desc')
      .executeTakeFirst();

    return row ? this.mapSubscriptionRow(row) : null;
  }

  async decrementSubscriptionCredits(
    subscriptionId: string,
    amount: number,
    trx?: TransactionOrDb,
  ): Promise<void> {
    const db = trx ?? this.db;
    await db
      .updateTable('subscriptions' as any)
      .set((eb: any) => ({
        credits_remaining: eb('credits_remaining', '-', amount),
        updated_at: new Date(),
      }))
      .where('subscription_id', '=', subscriptionId)
      .execute();
  }

  private mapSubscriptionRow(row: any): Subscription {
    return {
      subscriptionId: row.subscription_id,
      customerId: row.customer_id,
      tenantId: row.tenant_id,
      status: row.status,
      priceId: row.price_id,
      productId: row.product_id,
      currentPeriodStart: new Date(row.current_period_start),
      currentPeriodEnd: new Date(row.current_period_end),
      cancelAtPeriodEnd: row.cancel_at_period_end,
      canceledAt: row.canceled_at ? new Date(row.canceled_at) : null,
      endedAt: row.ended_at ? new Date(row.ended_at) : null,
      trialStart: row.trial_start ? new Date(row.trial_start) : null,
      trialEnd: row.trial_end ? new Date(row.trial_end) : null,
      creditsIncluded: Number(row.credits_included),
      creditsRemaining: Number(row.credits_remaining),
      metadata: row.metadata ?? {},
      stripeMetadata: row.stripe_metadata ?? {},
      createdAt: new Date(row.created_at),
      updatedAt: new Date(row.updated_at),
    };
  }

  // ─────────────────────────────────────────────────────────────────────────────
  // Transfers
  // ─────────────────────────────────────────────────────────────────────────────

  async insertTransfer(transfer: StripeTransfer, trx?: TransactionOrDb): Promise<void> {
    const db = trx ?? this.db;
    await db
      .insertInto('stripe_transfers' as any)
      .values({
        transfer_id: transfer.transferId,
        destination_account_id: transfer.destinationAccountId,
        amount_minor: transfer.amountMinor,
        currency: transfer.currency,
        status: transfer.status,
        source_type: transfer.sourceType,
        run_id: transfer.runId,
        payout_batch_id: transfer.payoutBatchId,
        source_transaction: transfer.sourceTransaction,
        description: transfer.description,
        idempotency_key: transfer.idempotencyKey,
        metadata: transfer.metadata,
        stripe_metadata: transfer.stripeMetadata,
        created_at: transfer.createdAt,
        updated_at: transfer.updatedAt,
      })
      .onConflict((oc) => oc.column('transfer_id').doNothing())
      .execute();
  }

  async findTransfersByAccount(
    accountId: string,
    limit = 100,
  ): Promise<StripeTransfer[]> {
    const rows = await this.db
      .selectFrom('stripe_transfers' as any)
      .selectAll()
      .where('destination_account_id', '=', accountId)
      .orderBy('created_at', 'desc')
      .limit(limit)
      .execute();

    return rows.map((row) => this.mapTransferRow(row));
  }

  private mapTransferRow(row: any): StripeTransfer {
    return {
      transferId: row.transfer_id,
      destinationAccountId: row.destination_account_id,
      amountMinor: Number(row.amount_minor),
      currency: row.currency,
      status: row.status,
      sourceType: row.source_type,
      runId: row.run_id,
      payoutBatchId: row.payout_batch_id,
      sourceTransaction: row.source_transaction,
      description: row.description,
      idempotencyKey: row.idempotency_key,
      metadata: row.metadata ?? {},
      stripeMetadata: row.stripe_metadata ?? {},
      createdAt: new Date(row.created_at),
      updatedAt: new Date(row.updated_at),
    };
  }

  // ─────────────────────────────────────────────────────────────────────────────
  // Webhook Events
  // ─────────────────────────────────────────────────────────────────────────────

  async insertWebhookEvent(event: StripeWebhookEvent): Promise<boolean> {
    try {
      await this.db
        .insertInto('stripe_webhook_events' as any)
        .values({
          event_id: event.eventId,
          event_type: event.eventType,
          api_version: event.apiVersion,
          processed: event.processed,
          processed_at: event.processedAt,
          processing_error: event.processingError,
          retry_count: event.retryCount,
          data: event.data,
          livemode: event.livemode,
          created_at: event.createdAt,
        })
        .execute();
      return true;
    } catch (error) {
      // Duplicate event (idempotency)
      if ((error as any).code === '23505') {
        return false;
      }
      throw error;
    }
  }

  async markWebhookEventProcessed(
    eventId: string,
    error?: string,
  ): Promise<void> {
    await this.db
      .updateTable('stripe_webhook_events' as any)
      .set({
        processed: !error,
        processed_at: new Date(),
        processing_error: error ?? null,
        retry_count: error
          ? sql`retry_count + 1`
          : sql`retry_count`,
      })
      .where('event_id', '=', eventId)
      .execute();
  }

  async findUnprocessedWebhookEvents(limit = 100): Promise<StripeWebhookEvent[]> {
    const rows = await this.db
      .selectFrom('stripe_webhook_events' as any)
      .selectAll()
      .where('processed', '=', false)
      .where('retry_count', '<', 5)
      .orderBy('created_at', 'asc')
      .limit(limit)
      .execute();

    return rows.map((row) => this.mapWebhookEventRow(row));
  }

  private mapWebhookEventRow(row: any): StripeWebhookEvent {
    return {
      eventId: row.event_id,
      eventType: row.event_type,
      apiVersion: row.api_version,
      processed: row.processed,
      processedAt: row.processed_at ? new Date(row.processed_at) : null,
      processingError: row.processing_error,
      retryCount: row.retry_count,
      data: row.data,
      livemode: row.livemode,
      createdAt: new Date(row.created_at),
    };
  }

  // ─────────────────────────────────────────────────────────────────────────────
  // Publisher Balances
  // ─────────────────────────────────────────────────────────────────────────────

  async upsertPublisherBalance(
    balance: PublisherBalance,
    trx?: TransactionOrDb,
  ): Promise<void> {
    const db = trx ?? this.db;
    await db
      .insertInto('publisher_balances' as any)
      .values({
        publisher_id: balance.publisherId,
        connected_account_id: balance.connectedAccountId,
        available_balance_minor: balance.availableBalanceMinor,
        pending_balance_minor: balance.pendingBalanceMinor,
        lifetime_earnings_minor: balance.lifetimeEarningsMinor,
        lifetime_payouts_minor: balance.lifetimePayoutsMinor,
        currency: balance.currency,
        last_synced_at: balance.lastSyncedAt,
        created_at: balance.createdAt,
        updated_at: balance.updatedAt,
      })
      .onConflict((oc) =>
        oc.column('publisher_id').doUpdateSet({
          connected_account_id: balance.connectedAccountId,
          available_balance_minor: balance.availableBalanceMinor,
          pending_balance_minor: balance.pendingBalanceMinor,
          lifetime_earnings_minor: balance.lifetimeEarningsMinor,
          lifetime_payouts_minor: balance.lifetimePayoutsMinor,
          last_synced_at: balance.lastSyncedAt,
          updated_at: new Date(),
        }),
      )
      .execute();
  }

  async findPublisherBalance(publisherId: string): Promise<PublisherBalance | null> {
    const row = await this.db
      .selectFrom('publisher_balances' as any)
      .selectAll()
      .where('publisher_id', '=', publisherId)
      .executeTakeFirst();

    return row ? this.mapPublisherBalanceRow(row) : null;
  }

  async incrementPublisherEarnings(
    publisherId: string,
    amountMinor: number,
    trx?: TransactionOrDb,
  ): Promise<void> {
    const db = trx ?? this.db;
    await db
      .updateTable('publisher_balances' as any)
      .set((eb: any) => ({
        pending_balance_minor: eb('pending_balance_minor', '+', amountMinor),
        lifetime_earnings_minor: eb('lifetime_earnings_minor', '+', amountMinor),
        updated_at: new Date(),
      }))
      .where('publisher_id', '=', publisherId)
      .execute();
  }

  async movePendingToAvailable(
    publisherId: string,
    amountMinor: number,
    trx?: TransactionOrDb,
  ): Promise<void> {
    const db = trx ?? this.db;
    await db
      .updateTable('publisher_balances' as any)
      .set((eb: any) => ({
        pending_balance_minor: eb('pending_balance_minor', '-', amountMinor),
        available_balance_minor: eb('available_balance_minor', '+', amountMinor),
        updated_at: new Date(),
      }))
      .where('publisher_id', '=', publisherId)
      .execute();
  }

  async recordPayout(
    publisherId: string,
    amountMinor: number,
    trx?: TransactionOrDb,
  ): Promise<void> {
    const db = trx ?? this.db;
    await db
      .updateTable('publisher_balances' as any)
      .set((eb: any) => ({
        available_balance_minor: eb('available_balance_minor', '-', amountMinor),
        lifetime_payouts_minor: eb('lifetime_payouts_minor', '+', amountMinor),
        updated_at: new Date(),
      }))
      .where('publisher_id', '=', publisherId)
      .execute();
  }

  private mapPublisherBalanceRow(row: any): PublisherBalance {
    return {
      publisherId: row.publisher_id,
      connectedAccountId: row.connected_account_id,
      availableBalanceMinor: Number(row.available_balance_minor),
      pendingBalanceMinor: Number(row.pending_balance_minor),
      lifetimeEarningsMinor: Number(row.lifetime_earnings_minor),
      lifetimePayoutsMinor: Number(row.lifetime_payouts_minor),
      currency: row.currency,
      lastSyncedAt: new Date(row.last_synced_at),
      createdAt: new Date(row.created_at),
      updatedAt: new Date(row.updated_at),
    };
  }

  // ─────────────────────────────────────────────────────────────────────────────
  // Payout Batches
  // ─────────────────────────────────────────────────────────────────────────────

  async createPayoutBatch(
    batch: Omit<PayoutBatch, 'batchId'>,
    trx?: TransactionOrDb,
  ): Promise<string> {
    const db = trx ?? this.db;
    const result = await db
      .insertInto('payout_batches' as any)
      .values({
        status: batch.status,
        total_amount_minor: batch.totalAmountMinor,
        currency: batch.currency,
        transfer_count: batch.transferCount,
        started_at: batch.startedAt,
        completed_at: batch.completedAt,
        error_message: batch.errorMessage,
        metadata: batch.metadata,
        created_at: batch.createdAt,
      })
      .returning('batch_id')
      .executeTakeFirst();

    return (result as any).batch_id;
  }

  async updatePayoutBatch(
    batchId: string,
    updates: Partial<PayoutBatch>,
    trx?: TransactionOrDb,
  ): Promise<void> {
    const db = trx ?? this.db;
    await db
      .updateTable('payout_batches' as any)
      .set({
        status: updates.status,
        total_amount_minor: updates.totalAmountMinor,
        transfer_count: updates.transferCount,
        started_at: updates.startedAt,
        completed_at: updates.completedAt,
        error_message: updates.errorMessage,
      })
      .where('batch_id', '=', batchId)
      .execute();
  }
}
