import { Injectable, Logger } from '@nestjs/common';
import { LedgerService } from '../ledger/ledger.service';
import { randomUUID } from 'crypto';

/**
 * Abstract strategy for interacting with external payment providers.
 * This allows us to swap Stripe for Lemon Squeezy or others later without changing core logic.
 */
export interface PaymentProvider {
  createCheckoutSession(params: {
    amountMinor: number;
    currency: string;
    metadata: Record<string, string>;
  }): Promise<{ url: string; providerSessionId: string }>;
}

@Injectable()
export class LocalPaymentProvider implements PaymentProvider {
  async createCheckoutSession(params: {
    amountMinor: number;
    currency: string;
    metadata: Record<string, string>;
  }) {
    // In a real app, this calls the provider API.
    // Here we just return a mock URL.
    return {
      url: `https://checkout.example.com/pay?amt=${params.amountMinor}&cur=${params.currency}`,
      providerSessionId: `sess_${randomUUID()}`,
    };
  }
}

@Injectable()
export class PaymentsService {
  private readonly logger = new Logger(PaymentsService.name);
  private readonly provider: PaymentProvider;

  constructor(private readonly ledger: LedgerService) {
    this.provider = new LocalPaymentProvider();
  }

  async createCheckout(body: {
    priceMinor: number;
    currency: string;
    runId?: string;
    installId?: string;
  }) {
    const { url, providerSessionId } = await this.provider.createCheckoutSession({
      amountMinor: body.priceMinor,
      currency: body.currency,
      metadata: {
        runId: body.runId ?? '',
        installId: body.installId ?? '',
      },
    });

    this.logger.log(`Created checkout session ${providerSessionId} for ${body.priceMinor} ${body.currency}`);

    return {
      checkoutUrl: url,
      sessionId: providerSessionId,
    };
  }

  async handleWebhook(body: any) {
    // Simulate a "payment_intent.succeeded" event
    // In reality, we'd switch on event type and verify signature.
    const eventType = body.type ?? 'payment_intent.succeeded';

    if (eventType === 'payment_intent.succeeded') {
      const amountMinor = body.data?.object?.amount ?? 1000;
      const currency = body.data?.object?.currency ?? 'usd';
      const metadata = body.data?.object?.metadata ?? {};
      const paymentId = body.data?.object?.id ?? `pi_${randomUUID()}`;

      this.logger.log(`Processing payment success: ${paymentId} for ${amountMinor} ${currency}`);

      // Record the incoming cash in the Ledger
      // Debit: Cash (Asset)
      // Credit: Unearned Revenue (Liability) or Platform Revenue
      // For this MVP, let's credit a generic 'customer_prepayments' account.

      await this.ledger.recordPosting([
        {
          entry_id: randomUUID(),
          account_id: 'asset:cash:stripe', // Cash account
          account_type: 'asset',
          direction: 'debit',
          minor: amountMinor,
          currency: currency.toUpperCase(),
          idempotency_key: `ledger_${paymentId}_debit`,
          description: `Payment capture ${paymentId}`,
          metadata: { paymentId, ...metadata },
        },
        {
          entry_id: randomUUID(),
          account_id: 'liability:prepayments', // Liability until service is delivered
          account_type: 'liability',
          direction: 'credit',
          minor: amountMinor,
          currency: currency.toUpperCase(),
          idempotency_key: `ledger_${paymentId}_credit`,
          description: `Customer prepayment ${paymentId}`,
          metadata: { paymentId, ...metadata },
        },
      ]);

      return { received: true, processed: true };
    }

    return { received: true, processed: false };
  }

  async refund(body: { runId: string; amountMinor?: number; reason?: string }) {
    const refundId = `rf_${randomUUID()}`;
    this.logger.log(`Processing refund ${refundId} for run ${body.runId}`);

    // TODO: Call provider refund API

    // Record refund in Ledger (Reverse the original flow)
    // Debit: Liability (Prepayments)
    // Credit: Cash
    // Note: In a real system we'd look up the original transaction amount.
    const amount = body.amountMinor ?? 1000; 

    await this.ledger.recordPosting([
      {
        entry_id: randomUUID(),
        account_id: 'liability:prepayments',
        account_type: 'liability',
        direction: 'debit',
        minor: amount,
        currency: 'USD',
        idempotency_key: `ledger_${refundId}_debit`,
        description: `Refund ${refundId} for run ${body.runId}`,
      },
      {
        entry_id: randomUUID(),
        account_id: 'asset:cash:stripe',
        account_type: 'asset',
        direction: 'credit',
        minor: amount,
        currency: 'USD',
        idempotency_key: `ledger_${refundId}_credit`,
        description: `Cash out for refund ${refundId}`,
      },
    ]);

    return { refundId, status: 'succeeded' };
  }
}
