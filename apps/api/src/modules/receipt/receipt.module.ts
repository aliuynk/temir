import { Module } from '@nestjs/common';

import { ReceiptKeysController } from './receipt.keys.controller';
import { ReceiptInternalController } from './receipt.internal.controller';
import { ReceiptController } from './receipt.controller';
import { ReceiptService } from './receipt.service';
import { ReceiptSigner } from './receipt.signer';

@Module({
  controllers: [ReceiptInternalController, ReceiptController, ReceiptKeysController],
  providers: [ReceiptService, ReceiptSigner],
  exports: [ReceiptService, ReceiptSigner],
})
export class ReceiptModule {}
