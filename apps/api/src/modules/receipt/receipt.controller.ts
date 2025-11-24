import { Controller, Get, NotFoundException, Param } from '@nestjs/common';

import { ReceiptService } from './receipt.service';

@Controller('runs')
export class ReceiptController {
  constructor(private readonly receipts: ReceiptService) {}

  @Get(':id/receipt')
  async getReceipt(@Param('id') runId: string) {
    try {
      const receipt = await this.receipts.getByRunId(runId);
      return {
        receiptId: receipt.receiptId,
        runId: receipt.runId,
        hostId: receipt.hostId,
        json: receipt.json,
        pdfUrl: receipt.pdfUrl,
        signature: receipt.signatureAlg
          ? {
              alg: receipt.signatureAlg,
              kid: receipt.signatureKid,
              jws: receipt.signatureJws,
            }
          : null,
        createdAt: receipt.createdAt.toISOString(),
      };
    } catch (error) {
      if (error instanceof NotFoundException) {
        throw error;
      }
      throw error;
    }
  }
}
