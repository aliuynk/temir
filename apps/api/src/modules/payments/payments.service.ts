import { Injectable } from '@nestjs/common';

@Injectable()
export class PaymentsService {
  createCheckout(body: any) {
    return {
      checkoutUrl: 'https://checkout.example/placeholder',
      priceMinor: body?.priceMinor ?? 0,
    };
  }

  refund(body: any) {
    return { refundId: `rf_${Math.random().toString(36).slice(2, 10)}`, runId: body?.runId };
  }

  handleWebhook(body: any) {
    return { received: true };
  }
}
