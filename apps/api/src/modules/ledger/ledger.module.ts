import { Module } from '@nestjs/common';

import { LedgerService } from './ledger.service';
import { TenantBalanceService } from './tenant-balance.service';

@Module({
  providers: [LedgerService, TenantBalanceService],
  exports: [LedgerService, TenantBalanceService],
})
export class LedgerModule {}
