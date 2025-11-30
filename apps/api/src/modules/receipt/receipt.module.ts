import { Module, forwardRef } from '@nestjs/common';

import { AuthModule } from '../auth/auth.module';
import { TenantModule } from '../tenant';
import { RunsModule } from '../runs/runs.module';
import { ReceiptKeysController } from './receipt.keys.controller';
import { ReceiptInternalController } from './receipt.internal.controller';
import { ReceiptController, ReceiptsListController } from './receipt.controller';
import { ReceiptService } from './receipt.service';
import { ReceiptSigner } from './receipt.signer';

@Module({
  imports: [
    AuthModule,
    TenantModule,
    forwardRef(() => RunsModule),
  ],
  controllers: [
    ReceiptInternalController,
    ReceiptController,
    ReceiptsListController,
    ReceiptKeysController,
  ],
  providers: [ReceiptService, ReceiptSigner],
  exports: [ReceiptService, ReceiptSigner],
})
export class ReceiptModule {}
