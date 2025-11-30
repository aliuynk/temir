import { Inject, Injectable, NotFoundException } from '@nestjs/common';
import type { Kysely, Selectable, Transaction } from 'kysely';

import { AppControlDatabase, CONTROL_DB_KYSELY } from '../../../database';
import { RunStatus } from '../domain/run-status';
import { Run, RunEvent } from '../domain/run.entity';

type DbOrTx = Kysely<AppControlDatabase> | Transaction<AppControlDatabase>;

type RunRow = Selectable<AppControlDatabase['runs']>;

type RunEventRow = Selectable<AppControlDatabase['run_events']>;

export interface CreateRunRecord {
  runId: string;
  tenantId: string;
  installId: string;
  helperId: string;
  helperVersion: string;
  surface: string;
  status: RunStatus;
  priceMinor: number;
  currency: string;
  platformCostMinor?: number;
  inputs: Record<string, unknown>;
  policySnapshot: Record<string, unknown> | null;
  createdAt: Date;
  hostId?: string | null;
}

export interface UpdateRunStatusInput {
  runId: string;
  status: RunStatus;
  error?: Record<string, unknown> | null;
  outputs?: Record<string, unknown> | null;
  receiptId?: string | null;
  hostId?: string | null;
  platformCostMinor?: number | null;
}

@Injectable()
export class RunsRepository {
  constructor(@Inject(CONTROL_DB_KYSELY) private readonly db: Kysely<AppControlDatabase>) { }

  async create(record: CreateRunRecord, executor?: DbOrTx): Promise<Run> {
    const q = (executor ?? this.db).withSchema('app_control');

    const row = await q
      .insertInto('runs')
      .values({
        run_id: record.runId,
        tenant_id: record.tenantId,
        install_id: record.installId,
        helper_id: record.helperId,
        helper_version: record.helperVersion,
        surface: record.surface,
        status: record.status,
        price_minor: record.priceMinor,
        currency: record.currency,
        platform_cost_minor: record.platformCostMinor ?? 0,
        inputs: record.inputs,
        policy_snapshot: record.policySnapshot ?? null,
        outputs: '{}',
        host_id: record.hostId ?? null,
        created_at: record.createdAt,
        updated_at: record.createdAt,
      })
      .returningAll()
      .executeTakeFirst();

    if (!row) {
      throw new Error('Failed to create run record');
    }

    return this.mapRunRow(row);
  }

  async updateStatus(input: UpdateRunStatusInput, executor?: DbOrTx): Promise<Run> {
    const q = (executor ?? this.db).withSchema('app_control');

    const update: Record<string, unknown> = {
      status: input.status,
      error: input.error ?? null,
      updated_at: new Date(),
    };
    if (input.outputs !== undefined) {
      update.outputs = input.outputs ?? {};
    }
    if (input.receiptId !== undefined) {
      update.receipt_id = input.receiptId ?? null;
    }
    if (input.hostId !== undefined) {
      update.host_id = input.hostId ?? null;
    }
    if (input.platformCostMinor !== undefined) {
      update.platform_cost_minor = input.platformCostMinor ?? 0;
    }

    const row = await q
      .updateTable('runs')
      .set(update)
      .where('run_id', '=', input.runId)
      .returningAll()
      .executeTakeFirst();

    if (!row) {
      throw new NotFoundException(`Run ${input.runId} not found for status transition`);
    }

    return this.mapRunRow(row);
  }

  async appendEvent(
    runId: string,
    status: RunStatus,
    detail: Record<string, unknown> | null,
    executor?: DbOrTx,
  ): Promise<void> {
    const q = (executor ?? this.db).withSchema('app_control');

    await q
      .insertInto('run_events')
      .values({
        run_id: runId,
        status,
        detail: detail ?? null,
      })
      .execute();
  }

  async findById(runId: string, executor?: DbOrTx): Promise<Run | null> {
    const q = (executor ?? this.db).withSchema('app_control');

    const row = await q
      .selectFrom('runs')
      .selectAll()
      .where('run_id', '=', runId)
      .limit(1)
      .executeTakeFirst();

    if (!row) {
      return null;
    }

    return this.mapRunRow(row);
  }

  async listEvents(runId: string, executor?: DbOrTx): Promise<RunEvent[]> {
    const q = (executor ?? this.db).withSchema('app_control');

    const rows = await q
      .selectFrom('run_events')
      .select(['event_id', 'run_id', 'status', 'detail', 'created_at'])
      .where('run_id', '=', runId)
      .orderBy('created_at', 'asc')
      .execute();

    return rows.map((row) => ({
      eventId: row.event_id,
      runId: row.run_id,
      status: row.status,
      detail: (row.detail as Record<string, unknown>) ?? null,
      createdAt: new Date(row.created_at),
    }));
  }

  private mapRunRow(row: RunRow): Run {
    return {
      runId: row.run_id,
      tenantId: row.tenant_id,
      installId: row.install_id,
      helperId: row.helper_id,
      helperVersion: row.helper_version,
      surface: row.surface,
      status: row.status,
      priceMinor: row.price_minor,
      currency: row.currency,
      inputs: (row.inputs as Record<string, unknown>) ?? {},
      policySnapshot: (row.policy_snapshot as Record<string, unknown>) ?? null,
      error: (row.error as Record<string, unknown>) ?? null,
      outputs: (row.outputs as Record<string, unknown>) ?? {},
      receiptId: row.receipt_id ?? null,
      hostId: row.host_id ?? null,
      createdAt: new Date(row.created_at),
      updatedAt: new Date(row.updated_at),
      platformCostMinor: row.platform_cost_minor ?? 0,
    };
  }
}
