import { Module } from '@nestjs/common';

import { ReceiptInternalController } from './receipt.internal.controller';
import { ReceiptController } from './receipt.controller';
import { ReceiptService } from './receipt.service';

@Module({
  controllers: [ReceiptInternalController, ReceiptController],
  providers: [ReceiptService],
  exports: [ReceiptService],
})
export class ReceiptModule {}
