import { Injectable, NotFoundException } from '@nestjs/common';
import type { QueryResultRow } from 'pg';

import { ControlDbService, DbExecutor } from '../../../database';
import { Run, RunEvent } from '../domain/run.entity';
import { RunStatus } from '../domain/run-status';

interface RunRow extends QueryResultRow {
  run_id: string;
  tenant_id: string;
  install_id: string;
  helper_id: string;
  helper_version: string;
  surface: string;
  status: RunStatus;
  price_minor: number;
  currency: string;
  inputs: Record<string, unknown>;
  policy_snapshot: Record<string, unknown> | null;
  error: Record<string, unknown> | null;
  created_at: Date;
  updated_at: Date;
}

interface RunEventRow extends QueryResultRow {
  event_id: string;
  run_id: string;
  status: RunStatus;
  detail: Record<string, unknown> | null;
  created_at: Date;
}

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
  inputs: Record<string, unknown>;
  policySnapshot: Record<string, unknown> | null;
  createdAt: Date;
}

export interface UpdateRunStatusInput {
  runId: string;
  status: RunStatus;
  error?: Record<string, unknown> | null;
}

@Injectable()
export class RunsRepository {
  constructor(private readonly db: ControlDbService) {}

  async create(record: CreateRunRecord, executor?: DbExecutor): Promise<Run> {
    const q = executor ?? this.db;
    const result = await q.query<RunRow>(
      `
        insert into app_control.runs (
          run_id,
          tenant_id,
          install_id,
          helper_id,
          helper_version,
          surface,
          status,
          price_minor,
          currency,
          inputs,
          policy_snapshot,
          created_at,
          updated_at
        )
        values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$12)
        returning *
      `,
      [
        record.runId,
        record.tenantId,
        record.installId,
        record.helperId,
        record.helperVersion,
        record.surface,
        record.status,
        record.priceMinor,
        record.currency,
        record.inputs,
        record.policySnapshot,
        record.createdAt,
      ],
    );
    const [row] = result.rows;
    if (!row) {
      throw new Error('Failed to create run record');
    }
    return this.mapRunRow(row);
  }

  async updateStatus(input: UpdateRunStatusInput, executor?: DbExecutor): Promise<Run> {
    const q = executor ?? this.db;
    const result = await q.query<RunRow>(
      `
        update app_control.runs
        set status = $2,
            error = $3,
            updated_at = now()
        where run_id = $1
        returning *
      `,
      [input.runId, input.status, input.error ?? null],
    );
    if (result.rowCount === 0) {
      throw new NotFoundException(`Run ${input.runId} not found for status transition`);
    }
    const [row] = result.rows;
    if (!row) {
      throw new NotFoundException(`Run ${input.runId} not found for status transition`);
    }
    return this.mapRunRow(row);
  }

  async appendEvent(
    runId: string,
    status: RunStatus,
    detail: Record<string, unknown> | null,
    executor?: DbExecutor,
  ) {
    const q = executor ?? this.db;
    await q.query(
      `
        insert into app_control.run_events (run_id, status, detail)
        values ($1,$2,$3)
      `,
      [runId, status, detail],
    );
  }

  async findById(runId: string, executor?: DbExecutor): Promise<Run | null> {
    const q = executor ?? this.db;
    const result = await q.query<RunRow>(
      `
        select *
        from app_control.runs
        where run_id = $1
        limit 1
      `,
      [runId],
    );
    if (result.rowCount === 0 || !result.rows[0]) return null;
    const [row] = result.rows;
    return this.mapRunRow(row);
  }

  async listEvents(runId: string, executor?: DbExecutor): Promise<RunEvent[]> {
    const q = executor ?? this.db;
    const result = await q.query<RunEventRow>(
      `
        select event_id, run_id, status, detail, created_at
        from app_control.run_events
        where run_id = $1
        order by created_at asc
      `,
      [runId],
    );
    return result.rows.map((row) => ({
      eventId: row.event_id,
      runId: row.run_id,
      status: row.status,
      detail: row.detail,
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
      inputs: row.inputs ?? {},
      policySnapshot: row.policy_snapshot ?? null,
      error: row.error ?? null,
      createdAt: new Date(row.created_at),
      updatedAt: new Date(row.updated_at),
    };
  }
}
