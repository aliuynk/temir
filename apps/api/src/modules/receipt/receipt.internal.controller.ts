import { Body, Controller, Post, UseGuards } from '@nestjs/common';

import { ReceiptService } from './receipt.service';
import { InternalTokenGuard } from '../../common/guards/internal-token.guard';

interface RegisterReceiptDto {
  runId: string;
  hostId: string;
  json: Record<string, unknown>;
  pdfUrl?: string | null;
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
