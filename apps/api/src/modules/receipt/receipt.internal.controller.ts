import { Body, Controller, Post, UseGuards } from '@nestjs/common';

import { InternalTokenGuard } from '../../common/guards/internal-token.guard';
import { ReceiptService } from './receipt.service';

interface RegisterReceiptDto {
  runId: string;
  hostId: string;
  json: Record<string, unknown>;
  pdfUrl?: string | null;
  signatureAlg?: string | null;
  signatureKid?: string | null;
}

@Controller('internal/receipts')
@UseGuards(InternalTokenGuard)
export class ReceiptInternalController {
  constructor(private readonly receipts: ReceiptService) {}

  @Post()
  register(@Body() body: RegisterReceiptDto) {
    return this.receipts.register(body);
  }
}

