import { isDeepStrictEqual } from 'node:util';

import { Inject, Injectable, NotFoundException } from '@nestjs/common';
import type { Kysely } from 'kysely';

import { ReceiptSigner } from './receipt.signer';
import type { AppControlDatabase } from '../../database';
import { CONTROL_DB_KYSELY } from '../../database';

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

export interface ReceiptListItem {
  receiptId: string;
  runId: string;
  hostId: string;
  helperId: string;
  helperName?: string;
  helperVersion: string;
  status: string;
  priceMinor: number;
  currency: string;
  surface: string;
  signed: boolean;
  pdfUrl: string | null;
  createdAt: string;
}

export interface ListReceiptsParams {
  tenantId: string;
  helperId?: string;
  startDate?: Date;
  endDate?: Date;
  limit?: number;
  offset?: number;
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

  async verifyStoredReceipt(receipt: ReceiptRecord): Promise<{
    verified: boolean;
    reason?:
      | 'unsigned'
      | 'unknown_kid'
      | 'unsupported_alg'
      | 'invalid_signature'
      | 'payload_mismatch'
      | 'malformed_payload';
  }> {
    if (!receipt.signatureJws) {
      return { verified: false, reason: 'unsigned' };
    }

    try {
      const verified = await this.signer.verifyJws(receipt.signatureJws);
      if (
        receipt.signatureKid &&
        verified.protectedHeader.kid &&
        receipt.signatureKid !== verified.protectedHeader.kid
      ) {
        return { verified: false, reason: 'invalid_signature' };
      }
      if (!isDeepStrictEqual(verified.payload, receipt.json)) {
        return { verified: false, reason: 'payload_mismatch' };
      }
      return { verified: true };
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      if (
        message === 'unknown_kid' ||
        message === 'unsupported_alg' ||
        message === 'malformed_payload'
      ) {
        return { verified: false, reason: message };
      }
      return { verified: false, reason: 'invalid_signature' };
    }
  }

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
        oc.column('run_id').doUpdateSet({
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

  async getById(receiptId: string): Promise<ReceiptRecord> {
    const row = await this.db
      .withSchema('app_control')
      .selectFrom('receipts')
      .selectAll()
      .where('receipt_id', '=', receiptId)
      .limit(1)
      .executeTakeFirst();

    if (!row) {
      throw new NotFoundException(`Receipt ${receiptId} not found`);
    }

    return this.mapRow(row as ReceiptDbRow);
  }

  /**
   * List receipts for a tenant with pagination and filtering.
   * Joins with runs table to get helper info and verify tenant access.
   */
  async listForTenant(
    params: ListReceiptsParams,
  ): Promise<{ receipts: ReceiptListItem[]; total: number }> {
    const limit = params.limit ?? 20;
    const offset = params.offset ?? 0;

    // Base query joining receipts with runs for tenant filtering
    let baseQuery = this.db
      .withSchema('app_control')
      .selectFrom('receipts')
      .innerJoin('runs', 'receipts.run_id', 'runs.run_id')
      .where('runs.tenant_id', '=', params.tenantId);

    // Apply filters
    if (params.helperId) {
      baseQuery = baseQuery.where('runs.helper_id', '=', params.helperId);
    }
    if (params.startDate) {
      baseQuery = baseQuery.where('receipts.created_at', '>=', params.startDate);
    }
    if (params.endDate) {
      baseQuery = baseQuery.where('receipts.created_at', '<=', params.endDate);
    }

    // Get total count
    const countResult = await baseQuery
      .select((eb) => eb.fn.countAll().as('count'))
      .executeTakeFirst();
    const total = Number(countResult?.count ?? 0);

    // Get paginated results
    const rows = await baseQuery
      .select([
        'receipts.receipt_id',
        'receipts.run_id',
        'receipts.host_id',
        'receipts.pdf_url',
        'receipts.signature_alg',
        'receipts.created_at',
        'runs.helper_id',
        'runs.helper_version',
        'runs.status',
        'runs.price_minor',
        'runs.currency',
        'runs.surface',
      ])
      .orderBy('receipts.created_at', 'desc')
      .limit(limit)
      .offset(offset)
      .execute();

    const receipts: ReceiptListItem[] = rows.map((row) => ({
      receiptId: row.receipt_id,
      runId: row.run_id,
      hostId: row.host_id,
      helperId: row.helper_id,
      helperVersion: row.helper_version,
      status: row.status,
      priceMinor: row.price_minor,
      currency: row.currency,
      surface: row.surface,
      signed: !!row.signature_alg,
      pdfUrl: row.pdf_url,
      createdAt: new Date(row.created_at).toISOString(),
    }));

    return { receipts, total };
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
