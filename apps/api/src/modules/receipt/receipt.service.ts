import { Inject, Injectable, NotFoundException } from '@nestjs/common';
import type { Kysely } from 'kysely';

import { AppControlDatabase, CONTROL_DB_KYSELY } from '../../database';
import { ReceiptSigner } from './receipt.signer';

export interface RegisterReceiptInput {
  runId: string;
  hostId: string;
  json: Record<string, unknown>;
  pdfUrl?: string | null;
}

export interface ReceiptRecord {
  receiptId: string;
  runId: string;
  hostId: string;
  json: Record<string, unknown>;
  pdfUrl: string | null;
  signatureAlg: string | null;
  signatureKid: string | null;
  signatureJws: string | null;
  createdAt: Date;
}

type ReceiptDbRow = {
  receipt_id: string;
  run_id: string;
  host_id: string;
  json: unknown;
  pdf_url: string | null;
  signature_alg: string | null;
  signature_kid: string | null;
  signature_jws: string | null;
  created_at: Date;
};

@Injectable()
export class ReceiptService {
  constructor(
    @Inject(CONTROL_DB_KYSELY) private readonly db: Kysely<AppControlDatabase>,
    private readonly signer: ReceiptSigner,
  ) {}

  async register(input: RegisterReceiptInput): Promise<ReceiptRecord> {
    const signature = await this.signer.sign(input.json);

    const row = await this.db
      .withSchema('app_control')
      .insertInto('receipts')
      .values({
        run_id: input.runId,
        host_id: input.hostId,
        json: input.json,
        pdf_url: input.pdfUrl ?? null,
        signature_alg: signature.alg,
        signature_kid: signature.kid,
        signature_jws: signature.jws,
      })
      .onConflict((oc) =>
        oc
          .column('run_id')
          .doUpdateSet({
            host_id: input.hostId,
            json: input.json,
            pdf_url: input.pdfUrl ?? null,
            signature_alg: signature.alg,
            signature_kid: signature.kid,
            signature_jws: signature.jws,
          }),
      )
      .returningAll()
      .executeTakeFirst();

    if (!row) {
      throw new Error('Failed to register receipt');
    }

    return this.mapRow(row as ReceiptDbRow);
  }

  async getByRunId(runId: string): Promise<ReceiptRecord> {
    const row = await this.db
      .withSchema('app_control')
      .selectFrom('receipts')
      .selectAll()
      .where('run_id', '=', runId)
      .limit(1)
      .executeTakeFirst();

    if (!row) {
      throw new NotFoundException(`Receipt for run ${runId} not found`);
    }

    return this.mapRow(row as ReceiptDbRow);
  }

  private mapRow(row: ReceiptDbRow): ReceiptRecord {
    return {
      receiptId: row.receipt_id,
      runId: row.run_id,
      hostId: row.host_id,
      json: (row.json as Record<string, unknown>) ?? {},
      pdfUrl: row.pdf_url ?? null,
      signatureAlg: row.signature_alg ?? null,
      signatureKid: row.signature_kid ?? null,
      signatureJws: row.signature_jws ?? null,
      createdAt: new Date(row.created_at),
    };
  }
}
