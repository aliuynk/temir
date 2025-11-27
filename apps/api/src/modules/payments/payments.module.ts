import { Module } from '@nestjs/common';

import { LedgerModule } from '../ledger/ledger.module';
import { RunsModule } from '../runs/runs.module';
import { PaymentsController } from './payments.controller';
import { PaymentsService } from './payments.service';
import { StripeProvider } from './providers/stripe.provider';
import { PaymentsRepository } from './repositories/payments.repository';
import { StripeWebhookHandler } from './stripe-webhook.handler';

/**
 * PaymentsModule
 *
 * Provides comprehensive Stripe integration:
 *
 * - StripeProvider: Low-level Stripe SDK wrapper
 * - PaymentsService: Business logic for payments, subscriptions, Connect
 * - PaymentsRepository: Database persistence
 * - StripeWebhookHandler: Webhook processing with signature verification
 * - PaymentsController: REST API endpoints
 *
 * Features:
 * - Per-run payments with checkout or payment intents
 * - Subscription management for credit buckets
 * - Stripe Connect for builder payouts
 * - Refund processing
 * - Idempotent webhook handling
 * - Double-entry ledger integration
 */
@Module({
  imports: [LedgerModule, RunsModule],
  controllers: [PaymentsController],
  providers: [
    StripeProvider,
    PaymentsRepository,
    PaymentsService,
    StripeWebhookHandler,
  ],
  exports: [PaymentsService, StripeProvider],
})
export class PaymentsModule {}
