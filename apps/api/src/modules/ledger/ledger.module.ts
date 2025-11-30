import { Module } from '@nestjs/common';

import { AuthModule } from '../auth/auth.module';
import { TenantModule } from '../tenant';
import { BillingController } from './billing.controller';
import { LedgerService } from './ledger.service';
import { TenantBalanceService } from './tenant-balance.service';

@Module({
  imports: [AuthModule, TenantModule],
  controllers: [BillingController],
  providers: [LedgerService, TenantBalanceService],
  exports: [LedgerService, TenantBalanceService],
})
export class LedgerModule {}
