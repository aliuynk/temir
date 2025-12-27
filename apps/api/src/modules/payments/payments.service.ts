import {
  BadRequestException,
  ForbiddenException,
  Inject,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import type { Kysely, Transaction } from 'kysely';

import type { AppControlDatabase } from '../../database';
import { CONTROL_DB_KYSELY } from '../../database';
import { LedgerService } from '../ledger/ledger.service';
import { StripeProvider } from './providers/stripe.provider';
import { PaymentsRepository } from './repositories/payments.repository';
import type {
  CancelSubscriptionParams,
  CheckoutSession,
  CreateCheckoutParams,
  CreateConnectedAccountParams,
  CreatePaymentIntentParams,
  CreateSubscriptionParams,
  OnboardingLink,
  OnboardingLinkParams,
  PaymentIntent,
  PublisherBalance,
  StripeConnectedAccount,
  StripeCustomer,
  Subscription,
} from './types/payment.types';
import { RunStatus } from '../runs/domain/run-status';
import { HelpersRepository } from '../runs/repositories/helpers.repository';
import { RunsRepository } from '../runs/repositories/runs.repository';
import { RunEventsEmitter } from '../runs/run-events.emitter';
import { buildRefundReversalLedgerEntriesFromOriginal } from '../runs/run-ledger.builder';

/**
 * PaymentsService
 *
 * High-level business logic for payment operations:
 * - Customer management
 * - Checkout sessions for per-run and subscription payments
 * - Connect onboarding for builders
 * - Transfers and payouts
 * - Refunds
 * - Ledger reconciliation
 *
 * This service orchestrates between:
 * - StripeProvider (Stripe API)
 * - PaymentsRepository (database)
 * - LedgerService (double-entry accounting)
 */
@Injectable()
export class PaymentsService {
  private readonly logger = new Logger(PaymentsService.name);

  constructor(
    private readonly stripe: StripeProvider,
    private readonly repository: PaymentsRepository,
    private readonly ledger: LedgerService,
    private readonly runsRepository: RunsRepository,
    private readonly helpersRepository: HelpersRepository,
    private readonly eventsEmitter: RunEventsEmitter,
    @Inject(CONTROL_DB_KYSELY)
    private readonly controlDb: Kysely<AppControlDatabase>,
  ) {}

  // ─────────────────────────────────────────────────────────────────────────────
  // Customer Management
  // ─────────────────────────────────────────────────────────────────────────────

  /**
   * Get or create a Stripe customer for a tenant.
   */
  async getOrCreateCustomer(
    tenantId: string,
    email?: string,
    name?: string,
  ): Promise<StripeCustomer> {
    // Check if customer exists in our DB
    let customer = await this.repository.findCustomerByTenant(tenantId);
    if (customer) {
      return customer;
    }

    // Create in Stripe
    customer = await this.stripe.createCustomer({
      tenantId,
      email,
      name,
    });

    // Persist to our DB
    await this.repository.upsertCustomer(customer);

    this.logger.log(`Created Stripe customer ${customer.customerId} for tenant ${tenantId}`);
    return customer;
  }

  // ─────────────────────────────────────────────────────────────────────────────
  // Checkout Sessions
  // ─────────────────────────────────────────────────────────────────────────────

  /**
   * Create a checkout session for a per-run payment.
   */
  async createRunCheckout(params: {
    tenantId: string;
    runId: string;
    amountMinor: number;
    successUrl: string;
    cancelUrl: string;
  }): Promise<CheckoutSession> {
    const customer = await this.getOrCreateCustomer(params.tenantId);

    // Get the run to determine if there's a connected account for the builder
    const run = await this.runsRepository.findById(params.runId);
    if (!run) {
      throw new NotFoundException(`Run ${params.runId} not found`);
    }

    const helperVersion = await this.helpersRepository.findVersionOrThrow(
      run.helperId,
      run.helperVersion,
    );

    // Calculate platform fee
    const platformFeePercent = this.stripe.getConfig().applicationFeePercent;

    const session = await this.stripe.createCheckoutSession({
      tenantId: params.tenantId,
      customerId: customer.customerId,
      mode: 'payment',
      amountMinor: params.amountMinor,
      runId: params.runId,
      successUrl: params.successUrl,
      cancelUrl: params.cancelUrl,
      applicationFeePercent: platformFeePercent,
      metadata: {
        run_id: params.runId,
        helper_id: run.helperId,
        helper_version: run.helperVersion,
      },
      idempotencyKey: `checkout_run_${params.runId}`,
    });

    this.logger.log(`Created checkout session ${session.sessionId} for run ${params.runId}`);
    return session;
  }

  /**
   * Create a checkout session for a subscription (credit bucket).
   */
  async createSubscriptionCheckout(params: {
    tenantId: string;
    priceId: string;
    successUrl: string;
    cancelUrl: string;
  }): Promise<CheckoutSession> {
    const customer = await this.getOrCreateCustomer(params.tenantId);

    const session = await this.stripe.createCheckoutSession({
      tenantId: params.tenantId,
      customerId: customer.customerId,
      mode: 'subscription',
      priceId: params.priceId,
      successUrl: params.successUrl,
      cancelUrl: params.cancelUrl,
      idempotencyKey: `checkout_sub_${params.tenantId}_${params.priceId}_${Date.now()}`,
    });

    this.logger.log(
      `Created subscription checkout ${session.sessionId} for tenant ${params.tenantId}`,
    );
    return session;
  }

  /**
   * Create a generic checkout session.
   */
  async createCheckout(params: CreateCheckoutParams): Promise<CheckoutSession> {
    const customer = params.customerId
      ? await this.repository.findCustomerById(params.customerId)
      : await this.getOrCreateCustomer(params.tenantId);

    if (!customer) {
      throw new NotFoundException('Customer not found');
    }

    return this.stripe.createCheckoutSession({
      ...params,
      customerId: customer.customerId,
    });
  }

  // ─────────────────────────────────────────────────────────────────────────────
  // Payment Intents (Direct API integration)
  // ─────────────────────────────────────────────────────────────────────────────

  /**
   * Create a payment intent for a run.
   * Used for custom payment flows (not checkout).
   */
  async createPaymentIntentForRun(params: {
    runId: string;
    tenantId: string;
  }): Promise<PaymentIntent> {
    const run = await this.runsRepository.findById(params.runId);
    if (!run) {
      throw new NotFoundException(`Run ${params.runId} not found`);
    }

    const customer = await this.getOrCreateCustomer(params.tenantId);

    // Get helper manifest to determine builder account
    const helperVersion = await this.helpersRepository.findVersionOrThrow(
      run.helperId,
      run.helperVersion,
    );

    // Check if builder has a connected account
    const builderAccount = await this.repository.findConnectedAccountByUser(
      helperVersion.manifest.owner_account_id ?? run.helperId,
    );

    const platformFeePercent = this.stripe.getConfig().applicationFeePercent;
    const applicationFeeMinor = this.stripe.calculateApplicationFee(
      run.priceMinor,
      platformFeePercent,
    );

    const intentParams: CreatePaymentIntentParams = {
      tenantId: params.tenantId,
      customerId: customer.customerId,
      amountMinor: run.priceMinor,
      currency: run.currency,
      runId: params.runId,
      description: `Run: ${run.helperId} v${run.helperVersion}`,
      idempotencyKey: `pi_run_${params.runId}`,
      metadata: {
        run_id: params.runId,
        helper_id: run.helperId,
        helper_version: run.helperVersion,
      },
    };

    // If builder has connected account, set up for split payment
    if (builderAccount?.onboardingComplete) {
      intentParams.applicationFeeMinor = applicationFeeMinor;
      intentParams.transferDestination = builderAccount.accountId;
    }

    const intent = await this.stripe.createPaymentIntent(intentParams);

    // Persist to DB
    await this.repository.upsertPaymentIntent(intent);

    this.logger.log(
      `Created payment intent ${intent.paymentIntentId} for run ${params.runId} ` +
        `(amount: ${intent.amountMinor}, fee: ${applicationFeeMinor})`,
    );

    return intent;
  }

  async getPaymentIntent(paymentIntentId: string): Promise<PaymentIntent | null> {
    return this.repository.findPaymentIntentById(paymentIntentId);
  }

  // ─────────────────────────────────────────────────────────────────────────────
  // Subscriptions
  // ─────────────────────────────────────────────────────────────────────────────

  async createSubscription(params: CreateSubscriptionParams): Promise<Subscription> {
    const subscription = await this.stripe.createSubscription(params);
    await this.repository.upsertSubscription(subscription);

    this.logger.log(
      `Created subscription ${subscription.subscriptionId} for tenant ${params.tenantId}`,
    );

    return subscription;
  }

  async cancelSubscription(params: CancelSubscriptionParams): Promise<Subscription> {
    const subscription = await this.stripe.cancelSubscription(params);
    await this.repository.upsertSubscription(subscription);

    this.logger.log(`Cancelled subscription ${params.subscriptionId}`);

    return subscription;
  }

  async getActiveSubscription(tenantId: string): Promise<Subscription | null> {
    return this.repository.findActiveSubscriptionByTenant(tenantId);
  }

  /**
   * Deduct credits from a subscription for a run.
   */
  async deductCredits(subscriptionId: string, amountMinor: number): Promise<void> {
    await this.repository.decrementSubscriptionCredits(subscriptionId, amountMinor);

    this.logger.log(`Deducted ${amountMinor} credits from subscription ${subscriptionId}`);
  }

  // ─────────────────────────────────────────────────────────────────────────────
  // Connect Onboarding (for builders)
  // ─────────────────────────────────────────────────────────────────────────────

  /**
   * Create a connected account for a builder.
   */
  async createConnectedAccount(
    params: CreateConnectedAccountParams,
  ): Promise<StripeConnectedAccount> {
    // Check if account already exists
    const existing = await this.repository.findConnectedAccountByUser(params.userId);
    if (existing) {
      return existing;
    }

    const account = await this.stripe.createConnectedAccount(params);
    await this.repository.upsertConnectedAccount(account);

    // Initialize publisher balance
    await this.repository.upsertPublisherBalance({
      publisherId: `publisher:${params.userId}`,
      connectedAccountId: account.accountId,
      availableBalanceMinor: 0,
      pendingBalanceMinor: 0,
      lifetimeEarningsMinor: 0,
      lifetimePayoutsMinor: 0,
      currency: account.defaultCurrency,
      lastSyncedAt: new Date(),
      createdAt: new Date(),
      updatedAt: new Date(),
    });

    this.logger.log(`Created connected account ${account.accountId} for user ${params.userId}`);

    return account;
  }

  /**
   * Get onboarding link for a builder to complete their Stripe account setup.
   */
  async getOnboardingLink(params: OnboardingLinkParams): Promise<OnboardingLink> {
    return this.stripe.createAccountOnboardingLink(params);
  }

  /**
   * Get the Express Dashboard login link for a builder.
   */
  async getExpressDashboardLink(accountId: string): Promise<string> {
    return this.stripe.createLoginLink(accountId);
  }

  async getConnectedAccount(userId: string): Promise<StripeConnectedAccount | null> {
    return this.repository.findConnectedAccountByUser(userId);
  }

  /**
   * Sync connected account status from Stripe.
   */
  async syncConnectedAccountStatus(accountId: string): Promise<StripeConnectedAccount | null> {
    const stripeAccount = await this.stripe.getConnectedAccount(accountId);
    if (!stripeAccount) {
      return null;
    }

    await this.repository.upsertConnectedAccount(stripeAccount);
    return stripeAccount;
  }

  // ─────────────────────────────────────────────────────────────────────────────
  // Transfers & Payouts
  // ─────────────────────────────────────────────────────────────────────────────

  /**
   * Create a transfer to a connected account for a completed run.
   */
  async createRunTransfer(params: {
    runId: string;
    destinationAccountId: string;
    amountMinor: number;
    sourceTransaction?: string;
  }): Promise<void> {
    const transfer = await this.stripe.createTransfer({
      destinationAccountId: params.destinationAccountId,
      amountMinor: params.amountMinor,
      sourceType: 'run',
      runId: params.runId,
      sourceTransaction: params.sourceTransaction,
      idempotencyKey: `transfer_run_${params.runId}`,
      description: `Payout for run ${params.runId}`,
    });

    await this.repository.insertTransfer(transfer);

    // Update publisher balance
    const publisherId = await this.getPublisherIdForAccount(params.destinationAccountId);
    if (publisherId) {
      await this.repository.recordPayout(publisherId, params.amountMinor);
    }

    this.logger.log(
      `Created transfer ${transfer.transferId} of ${params.amountMinor} to ${params.destinationAccountId}`,
    );
  }

  /**
   * Get publisher balance (earnings, pending, available).
   */
  async getPublisherBalance(userId: string): Promise<PublisherBalance | null> {
    const publisherId = `publisher:${userId}`;
    return this.repository.findPublisherBalance(publisherId);
  }

  private async getPublisherIdForAccount(accountId: string): Promise<string | null> {
    const account = await this.repository.findConnectedAccountById(accountId);
    return account ? `publisher:${account.userId}` : null;
  }

  // ─────────────────────────────────────────────────────────────────────────────
  // Refunds
  // ─────────────────────────────────────────────────────────────────────────────

  /**
   * Process a refund for a run.
   * This handles both Stripe refund and ledger reversal.
   */
  async refundRun(params: {
    runId: string;
    tenantId: string;
    requestedByUserId: string;
    reason?: string;
    amountMinor?: number;
  }): Promise<{ refundId: string; status: string }> {
    const idempotencyKey = `refund:run:${params.runId}`;
    this.logger.log(`Processing refund request ${idempotencyKey}`);

    const requestedAt = new Date();
    const run = await this.runsRepository.findById(params.runId);
    if (!run) {
      throw new NotFoundException(`Run ${params.runId} not found`);
    }

    if (run.tenantId !== params.tenantId) {
      throw new ForbiddenException(
        `Run ${params.runId} does not belong to tenant ${params.tenantId}`,
      );
    }

    if (run.status !== RunStatus.Succeeded) {
      throw new BadRequestException(`Run ${params.runId} is not refundable (status=${run.status})`);
    }

    const amount = params.amountMinor ?? run.priceMinor;
    if (amount !== run.priceMinor) {
      throw new BadRequestException('Partial refunds are not supported yet');
    }

    const refundRow = await this.controlDb
      .transaction()
      .execute(async (tx: Transaction<AppControlDatabase>) => {
        const q = tx.withSchema('app_control');

        await q
          .insertInto('refunds')
          .values({
            run_id: run.runId,
            amount_minor: amount,
            currency: run.currency,
            reason: params.reason ?? null,
            status: 'pending',
            idempotency_key: idempotencyKey,
            metadata: {
              requestedByUserId: params.requestedByUserId,
              requestedAt: requestedAt.toISOString(),
            },
          })
          .onConflict((oc) => oc.column('idempotency_key').doNothing())
          .execute();

        const row = await q
          .selectFrom('refunds')
          .selectAll()
          .where('idempotency_key', '=', idempotencyKey)
          .limit(1)
          .executeTakeFirst();

        if (!row) {
          throw new Error(`Failed to create or load refund record for ${idempotencyKey}`);
        }

        return row;
      });

    if (refundRow.status === 'succeeded' && refundRow.processed_at) {
      return { refundId: refundRow.refund_id, status: 'succeeded' };
    }

    if (refundRow.amount_minor !== amount || refundRow.currency !== run.currency) {
      throw new BadRequestException(
        `Refund request mismatch for ${params.runId}: expected ${amount} ${run.currency}`,
      );
    }

    let stripeRefundId: string | null = null;

    try {
      // Build ledger reversals from actual posted entries (source of truth).
      const runPostingEntries = await this.ledger.listEntries({
        runId: run.runId,
        idempotencyKeyPrefix: `${run.runId}:`,
      });
      if (runPostingEntries.length === 0) {
        throw new BadRequestException(`Run ${params.runId} has no ledger postings to reverse`);
      }

      // If the run was funded by a Stripe payment intent, issue a Stripe refund AND reverse the
      // corresponding cash/balance ledger posting for the payment intent.
      const paymentIntent = await this.repository.findSucceededPaymentIntentByRun(params.runId);

      let paymentPostingEntries: typeof runPostingEntries = [];

      if (paymentIntent) {
        if (!this.stripe.isConfigured()) {
          throw new BadRequestException('Stripe is not configured; cannot refund card payment');
        }
        if (paymentIntent.amountMinor !== amount || paymentIntent.currency !== run.currency) {
          throw new BadRequestException(
            `Payment intent mismatch for ${params.runId}: expected ${amount} ${run.currency}`,
          );
        }

        const refund = await this.stripe.createRefund({
          paymentIntentId: paymentIntent.paymentIntentId,
          amountMinor: amount,
          reason: 'requested_by_customer',
          runId: params.runId,
          idempotencyKey: `refund_${refundRow.refund_id}`,
        });
        stripeRefundId = refund.refundId;

        paymentPostingEntries = await this.ledger.listEntries({
          runId: run.runId,
          idempotencyKeyPrefix: `ledger_${paymentIntent.paymentIntentId}_`,
        });
        if (paymentPostingEntries.length === 0) {
          throw new Error(
            `Missing ledger posting for payment intent ${paymentIntent.paymentIntentId}`,
          );
        }
      }

      const reversedRunEntries = buildRefundReversalLedgerEntriesFromOriginal({
        runId: run.runId,
        refundId: refundRow.refund_id,
        reason: params.reason ?? null,
        originalEntries: runPostingEntries,
      });
      const reversedPaymentEntries =
        paymentPostingEntries.length > 0
          ? buildRefundReversalLedgerEntriesFromOriginal({
              runId: run.runId,
              refundId: refundRow.refund_id,
              reason: params.reason ?? null,
              originalEntries: paymentPostingEntries,
            })
          : [];

      await this.ledger.recordPosting([...reversedRunEntries, ...reversedPaymentEntries]);
    } catch (error) {
      this.logger.error(
        { err: error, refundId: refundRow.refund_id, runId: params.runId },
        'Refund processing failed',
      );

      await this.controlDb.transaction().execute(async (tx: Transaction<AppControlDatabase>) => {
        const q = tx.withSchema('app_control');
        const current = await q
          .selectFrom('refunds')
          .select(['refund_id', 'processed_at', 'metadata'])
          .where('refund_id', '=', refundRow.refund_id)
          .limit(1)
          .executeTakeFirst();

        if (!current || current.processed_at) {
          return;
        }

        const existingMetadata = (current.metadata as Record<string, unknown> | null) ?? {};
        await q
          .updateTable('refunds')
          .set({
            status: 'failed',
            metadata: {
              ...existingMetadata,
              failedAt: new Date().toISOString(),
              errorMessage: (error as Error).message ?? String(error),
            },
          })
          .where('refund_id', '=', refundRow.refund_id)
          .where('processed_at', 'is', null)
          .execute();
      });

      throw error;
    }

    // Mark the refund as completed and transition the run in a single transaction.
    // Only the first completion writes the run_event and emits SSE.
    const processedAt = new Date();
    const completion = await this.controlDb
      .transaction()
      .execute(async (tx: Transaction<AppControlDatabase>) => {
        const q = tx.withSchema('app_control');

        const existingMetadata = (refundRow.metadata as Record<string, unknown> | null) ?? {};
        const updatedRefund = await q
          .updateTable('refunds')
          .set({
            status: 'succeeded',
            processed_at: processedAt,
            metadata: {
              ...existingMetadata,
              completedByUserId: params.requestedByUserId,
              completedAt: processedAt.toISOString(),
              stripeRefundId,
            },
          })
          .where('refund_id', '=', refundRow.refund_id)
          .where('processed_at', 'is', null)
          .returningAll()
          .executeTakeFirst();

        if (!updatedRefund) {
          return { didComplete: false as const };
        }

        const updatedRun = await this.runsRepository.updateStatus(
          { runId: run.runId, status: RunStatus.Refunded },
          tx,
        );
        await this.runsRepository.appendEvent(
          run.runId,
          RunStatus.Refunded,
          {
            refundId: refundRow.refund_id,
            stripeRefundId,
            reason: params.reason ?? null,
            refundedBy: params.requestedByUserId,
            refundedAt: processedAt.toISOString(),
          },
          tx,
        );

        return { didComplete: true as const, updatedRun };
      });

    if (completion.didComplete) {
      this.eventsEmitter.emit({
        runId: run.runId,
        status: RunStatus.Refunded,
        tenantId: run.tenantId,
        timestamp: processedAt,
        detail: {
          refundId: refundRow.refund_id,
          stripeRefundId,
          reason: params.reason ?? null,
        },
      });
    }

    this.logger.log(`Refund ${refundRow.refund_id} completed for run ${params.runId}`);
    return { refundId: refundRow.refund_id, status: 'succeeded' };
  }

  // ─────────────────────────────────────────────────────────────────────────────
  // Configuration
  // ─────────────────────────────────────────────────────────────────────────────

  getPublishableKey(): string {
    return this.stripe.getConfig().publishableKey;
  }

  isConfigured(): boolean {
    return this.stripe.isConfigured();
  }
}
