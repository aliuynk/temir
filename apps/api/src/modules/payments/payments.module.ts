import { Module } from '@nestjs/common';

import { AuthModule } from '../auth/auth.module';
import { LedgerModule } from '../ledger/ledger.module';
import { RunsModule } from '../runs/runs.module';
import { TenantModule } from '../tenant';
import { BuilderController } from './builder.controller';
import { CreditsController } from './credits.controller';
import { HostingCreditsController } from './hosting-credits.controller';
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
 * - CreditsController: Credits purchase and balance endpoints
 * - HostingCreditsController: Builder hosting credits endpoints
 * - BuilderController: Builder earnings and Stripe Connect endpoints
 *
 * Features:
 * - Per-run payments with checkout or payment intents
 * - Subscription management for credit buckets
 * - Stripe Connect for builder payouts
 * - Credits top-up with bonus packages
 * - Hosting credits for L2/L3 execution
 * - Builder earnings dashboard
 * - Refund processing
 * - Idempotent webhook handling
 * - Double-entry ledger integration
 */
@Module({
  imports: [AuthModule, TenantModule, LedgerModule, RunsModule],
  controllers: [PaymentsController, CreditsController, HostingCreditsController, BuilderController],
  providers: [
    StripeProvider,
    PaymentsRepository,
    PaymentsService,
    StripeWebhookHandler,
  ],
  exports: [PaymentsService, StripeProvider, PaymentsRepository],
})
export class PaymentsModule {}
