import { Inject, Injectable, Logger, NotFoundException, BadRequestException } from '@nestjs/common';
import { randomUUID } from 'crypto';
import type { Kysely } from 'kysely';

import { AppControlDatabase, CONTROL_DB_KYSELY } from '../../database';
import { LedgerService } from '../ledger/ledger.service';
import { RunStatus } from '../runs/domain/run-status';
import { Run } from '../runs/domain/run.entity';
import { HelpersRepository } from '../runs/repositories/helpers.repository';
import { RunsRepository } from '../runs/repositories/runs.repository';
import { buildRunLedgerEntries } from '../runs/run-ledger.builder';
import type { LedgerEntry } from '@ac/schemas';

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

  constructor(
    private readonly ledger: LedgerService,
    private readonly runsRepository: RunsRepository,
    private readonly helpersRepository: HelpersRepository,
    @Inject(CONTROL_DB_KYSELY)
    private readonly controlDb: Kysely<AppControlDatabase>,
  ) {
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

    this.logger.log(
      `Created checkout session ${providerSessionId} for ${body.priceMinor} ${body.currency}`,
    );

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

    const run = await this.runsRepository.findById(body.runId);
    if (!run) {
      throw new NotFoundException(`Run ${body.runId} not found for refund`);
    }
    if (run.status !== RunStatus.Succeeded) {
      throw new BadRequestException(`Run ${body.runId} is not refundable (status=${run.status})`);
    }

    const helperVersion = await this.helpersRepository.findVersionOrThrow(
      run.helperId,
      run.helperVersion,
    );

    const amount = body.amountMinor ?? run.priceMinor;
    if (amount !== run.priceMinor) {
      throw new BadRequestException('Partial refunds are not supported yet');
    }

    // Build reversal postings by inverting original run ledger entries.
    const originalEntries = buildRunLedgerEntries(run as Run, helperVersion.manifest);
    const reversed: Array<
      Omit<LedgerEntry, 'entry_id' | 'ts'> & { entry_id?: string; ts?: string }
    > = originalEntries.map((entry) => ({
      run_id: run.runId,
      account_id: entry.account_id,
      account_type: entry.account_type,
      direction: entry.direction === 'debit' ? ('credit' as const) : ('debit' as const),
      minor: entry.minor,
      currency: entry.currency,
      description: `Refund ${refundId} reversing ${entry.description ?? 'run posting'}`,
      idempotency_key: `${refundId}:${entry.idempotency_key ?? entry.account_id}`,
      metadata: { ...(entry.metadata ?? {}), refundId },
    }));

    await this.controlDb.transaction().execute(async (tx) => {
      await tx
        .withSchema('app_control')
        .insertInto('refunds')
        .values({
          refund_id: refundId,
          run_id: run.runId,
          amount_minor: amount,
          currency: run.currency,
          reason: body.reason ?? null,
          status: 'succeeded',
          idempotency_key: `${refundId}`,
          metadata: {},
        })
        .onConflict((oc) => oc.column('idempotency_key').doNothing())
        .execute();

      await this.runsRepository.updateStatus({ runId: run.runId, status: RunStatus.Refunded }, tx);
      await this.runsRepository.appendEvent(
        run.runId,
        RunStatus.Refunded,
        {
          refundId,
          amountMinor: amount,
          reason: body.reason ?? null,
        },
        tx,
      );
    });

    await this.ledger.recordPosting(reversed);

    return { refundId, status: 'succeeded' };
  }
}
