import { Controller, Get } from '@nestjs/common';

import { ReceiptSigner } from './receipt.signer';

/**
 * Public endpoint for verifying receipt signatures.
 *
 * This is intentionally NOT protected by InternalTokenGuard because public keys
 * must be distributable to enable offline / third-party verification.
 */
@Controller('.well-known')
export class ReceiptWellKnownController {
  constructor(private readonly signer: ReceiptSigner) {}

  @Get('receipts-jwks.json')
  async getReceiptsJwks() {
    return this.signer.getJwks();
  }
}

