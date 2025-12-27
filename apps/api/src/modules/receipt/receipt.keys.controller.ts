import { Controller, Get, UseGuards } from '@nestjs/common';

import { ReceiptSigner } from './receipt.signer';
import { InternalTokenGuard } from '../../common/guards/internal-token.guard';

@Controller('internal/keys/receipts')
@UseGuards(InternalTokenGuard)
export class ReceiptKeysController {
  constructor(private readonly signer: ReceiptSigner) {}

  @Get('jwks')
  async getJwks() {
    return this.signer.getJwks();
  }
}
