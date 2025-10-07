import { Body, Controller, Post } from '@nestjs/common';
import { PaymentsService } from './payments.service';

@Controller('payments')
export class PaymentsController {
  constructor(private readonly svc: PaymentsService) {}

  @Post('checkout')
  checkout(@Body() body: any) {
    return this.svc.createCheckout(body);
  }

  @Post('refunds')
  refund(@Body() body: any) {
    return this.svc.refund(body);
  }

  @Post('webhooks')
  webhook(@Body() body: any) {
    return this.svc.handleWebhook(body);
  }
}

