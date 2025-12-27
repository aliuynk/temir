import { Module, forwardRef } from '@nestjs/common';

import { RunsModule } from '../runs/runs.module';
import { TenantModule } from '../tenant';
import { ReceiptController, ReceiptsListController } from './receipt.controller';
import { ReceiptInternalController } from './receipt.internal.controller';
import { ReceiptKeysController } from './receipt.keys.controller';
import { ReceiptService } from './receipt.service';
import { ReceiptSigner } from './receipt.signer';
import { ReceiptWellKnownController } from './receipt.well-known.controller';
import { AuthModule } from '../auth/auth.module';

@Module({
  imports: [AuthModule, TenantModule, forwardRef(() => RunsModule)],
  controllers: [
    ReceiptInternalController,
    ReceiptController,
    ReceiptsListController,
    ReceiptKeysController,
    ReceiptWellKnownController,
  ],
  providers: [ReceiptService, ReceiptSigner],
  exports: [ReceiptService, ReceiptSigner],
})
export class ReceiptModule {}
