import { Controller, Get, UseGuards } from '@nestjs/common';

import { InternalTokenGuard } from '../../common/guards/internal-token.guard';
import { ReceiptSigner } from './receipt.signer';

@Controller('internal/keys/receipts')
@UseGuards(InternalTokenGuard)
export class ReceiptKeysController {
  constructor(private readonly signer: ReceiptSigner) {}

  @Get('jwks')
  async getJwks() {
    return this.signer.getJwks();
  }
}
