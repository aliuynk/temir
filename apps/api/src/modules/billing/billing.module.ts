import { Module } from '@nestjs/common';

import { DatabaseModule } from '../../database';
import { AuthModule } from '../auth/auth.module';
import { PaymentsModule } from '../payments/payments.module';
import { LedgerModule } from '../ledger/ledger.module';
import { TenantModule } from '../tenant';

import { BillingControllerV2 } from './billing.controller';
import { BillingService } from './billing.service';

/**
 * BillingModule v2
 *
 * Enhanced billing features:
 * - Invoice history with PDF downloads
 * - Stripe Customer Portal integration
 * - Spend alerts and budget management
 * - Detailed usage breakdown analytics
 */
@Module({
  imports: [
    DatabaseModule,
    AuthModule,
    TenantModule,
    PaymentsModule,
    LedgerModule,
  ],
  controllers: [BillingControllerV2],
  providers: [BillingService],
  exports: [BillingService],
})
export class BillingModule {}

