import { Inject, Injectable, NotFoundException } from '@nestjs/common';
import type { Kysely, Selectable, Transaction } from 'kysely';
import { sql } from 'kysely';

import type { AppControlDatabase } from '../../../database';
import { CONTROL_DB_KYSELY } from '../../../database';
import { ActiveRunStatuses, type RunStatus } from '../domain/run-status';
import type { Run, RunEvent } from '../domain/run.entity';
import type { ListRunsQueryDto, RunSummaryDto } from '../dto/list-runs.dto';

type DbOrTx = Kysely<AppControlDatabase> | Transaction<AppControlDatabase>;

type RunRow = Selectable<AppControlDatabase['runs']>;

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
  integrationKeyId?: string | null;
  inputs: Record<string, unknown>;
  policySnapshot: Record<string, unknown> | null;
  createdAt: Date;
  hostId?: string | null;
  parentRunId?: string | null;
  runGroupId?: string | null;
  runDepth?: number;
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

export interface UpdateRunLineageInput {
  runId: string;
  parentRunId?: string | null;
  runGroupId?: string | null;
  runDepth?: number;
}

@Injectable()
export class RunsRepository {
  constructor(@Inject(CONTROL_DB_KYSELY) private readonly db: Kysely<AppControlDatabase>) {}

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
        integration_key_id: record.integrationKeyId ?? null,
        inputs: record.inputs,
        policy_snapshot: record.policySnapshot ?? null,
        outputs: '{}',
        host_id: record.hostId ?? null,
        parent_run_id: record.parentRunId ?? null,
        run_group_id: record.runGroupId ?? null,
        run_depth: record.runDepth ?? 0,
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

  async updateLineage(input: UpdateRunLineageInput, executor?: DbOrTx): Promise<Run> {
    const q = (executor ?? this.db).withSchema('app_control');

    const update: Record<string, unknown> = {
      updated_at: new Date(),
    };
    if (input.parentRunId !== undefined) {
      update.parent_run_id = input.parentRunId ?? null;
    }
    if (input.runGroupId !== undefined) {
      update.run_group_id = input.runGroupId ?? null;
    }
    if (input.runDepth !== undefined) {
      update.run_depth = input.runDepth;
    }

    const row = await q
      .updateTable('runs')
      .set(update)
      .where('run_id', '=', input.runId)
      .returningAll()
      .executeTakeFirst();

    if (!row) {
      throw new NotFoundException(`Run ${input.runId} not found for lineage update`);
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

  /**
   * List runs for a tenant with pagination and filtering.
   */
  async listForTenant(
    query: ListRunsQueryDto,
    executor?: DbOrTx,
  ): Promise<{ runs: RunSummaryDto[]; total: number }> {
    const q = (executor ?? this.db).withSchema('app_control');
    const limit = query.limit ?? 20;
    const offset = query.offset ?? 0;

    // Build base query with tenant filter
    let baseQuery = q.selectFrom('runs').where('tenant_id', '=', query.tenantId);

    // Apply filters
    if (query.helperId) {
      baseQuery = baseQuery.where('helper_id', '=', query.helperId);
    }
    if (query.installId) {
      baseQuery = baseQuery.where('install_id', '=', query.installId);
    }
    if (query.status) {
      baseQuery = baseQuery.where('status', '=', query.status);
    }
    if (query.surface) {
      baseQuery = baseQuery.where('surface', '=', query.surface);
    }
    if (query.startDate) {
      baseQuery = baseQuery.where('created_at', '>=', new Date(query.startDate));
    }
    if (query.endDate) {
      baseQuery = baseQuery.where('created_at', '<=', new Date(query.endDate));
    }

    // Get total count
    const countResult = await baseQuery
      .select((eb) => eb.fn.countAll().as('count'))
      .executeTakeFirst();
    const total = Number(countResult?.count ?? 0);

    // Get paginated results with sorting
    const sortColumn =
      query.sortBy === 'updatedAt'
        ? 'updated_at'
        : query.sortBy === 'status'
          ? 'status'
          : 'created_at';
    const sortOrder = query.sortOrder === 'asc' ? 'asc' : 'desc';

    const rows = await baseQuery
      .selectAll()
      .orderBy(sortColumn, sortOrder)
      .limit(limit)
      .offset(offset)
      .execute();

    const runs: RunSummaryDto[] = rows.map((row) => {
      const createdAt = new Date(row.created_at);
      const updatedAt = new Date(row.updated_at);
      const durationMs = updatedAt.getTime() - createdAt.getTime();

      return {
        runId: row.run_id,
        tenantId: row.tenant_id,
        installId: row.install_id,
        helperId: row.helper_id,
        helperVersion: row.helper_version,
        surface: row.surface,
        status: row.status,
        priceMinor: Number(row.price_minor),
        currency: row.currency,
        receiptId: row.receipt_id ?? null,
        createdAt: createdAt.toISOString(),
        updatedAt: updatedAt.toISOString(),
        durationMs: ActiveRunStatuses.has(row.status) ? undefined : durationMs,
        error: row.error
          ? {
              code: (row.error as Record<string, unknown>).code as string | undefined,
              message: (row.error as Record<string, unknown>).message as string | undefined,
            }
          : null,
      };
    });

    return { runs, total };
  }

  /**
   * Get aggregated stats for a tenant's runs.
   */
  async getStats(
    tenantId: string,
    startDate?: Date,
    endDate?: Date,
    executor?: DbOrTx,
  ): Promise<{
    totalRuns: number;
    successfulRuns: number;
    failedRuns: number;
    pendingRuns: number;
    runningRuns: number;
    cancelledRuns: number;
    totalSpendMinor: number;
    avgDurationMs: number;
  }> {
    const q = (executor ?? this.db).withSchema('app_control');

    let baseQuery = q.selectFrom('runs').where('tenant_id', '=', tenantId);

    if (startDate) {
      baseQuery = baseQuery.where('created_at', '>=', startDate);
    }
    if (endDate) {
      baseQuery = baseQuery.where('created_at', '<=', endDate);
    }

    const result = await baseQuery
      .select([
        sql<number>`COUNT(*)`.as('total_runs'),
        sql<number>`COUNT(*) FILTER (WHERE status = 'succeeded')`.as('successful_runs'),
        sql<number>`COUNT(*) FILTER (WHERE status = 'failed')`.as('failed_runs'),
        sql<number>`COUNT(*) FILTER (WHERE status = 'pending')`.as('pending_runs'),
        sql<number>`COUNT(*) FILTER (WHERE status IN ('running', 'awaiting_interaction', 'awaiting_sub_agent'))`.as(
          'running_runs',
        ),
        sql<number>`COUNT(*) FILTER (WHERE status = 'cancelled')`.as('cancelled_runs'),
        sql<number>`COALESCE(SUM(price_minor), 0)`.as('total_spend_minor'),
        sql<number>`COALESCE(AVG(EXTRACT(EPOCH FROM (updated_at - created_at)) * 1000) FILTER (WHERE status IN ('succeeded', 'failed')), 0)`.as(
          'avg_duration_ms',
        ),
      ])
      .executeTakeFirst();

    return {
      totalRuns: Number(result?.total_runs ?? 0),
      successfulRuns: Number(result?.successful_runs ?? 0),
      failedRuns: Number(result?.failed_runs ?? 0),
      pendingRuns: Number(result?.pending_runs ?? 0),
      runningRuns: Number(result?.running_runs ?? 0),
      cancelledRuns: Number(result?.cancelled_runs ?? 0),
      totalSpendMinor: Number(result?.total_spend_minor ?? 0),
      avgDurationMs: Math.round(Number(result?.avg_duration_ms ?? 0)),
    };
  }

  /**
   * Get daily run stats for trend charts.
   */
  async getDailyStats(
    tenantId: string,
    days: number = 7,
    executor?: DbOrTx,
  ): Promise<
    Array<{
      date: string;
      runs: number;
      successful: number;
      failed: number;
      spendMinor: number;
    }>
  > {
    const q = (executor ?? this.db).withSchema('app_control');

    // Calculate the date N days ago
    const startDate = new Date();
    startDate.setDate(startDate.getDate() - days);

    const results = await q
      .selectFrom('runs')
      .where('tenant_id', '=', tenantId)
      .where('created_at', '>=', startDate)
      .select([
        sql<string>`DATE(created_at)`.as('date'),
        sql<number>`COUNT(*)`.as('runs'),
        sql<number>`COUNT(*) FILTER (WHERE status = 'succeeded')`.as('successful'),
        sql<number>`COUNT(*) FILTER (WHERE status = 'failed')`.as('failed'),
        sql<number>`COALESCE(SUM(price_minor), 0)`.as('spend_minor'),
      ])
      .groupBy(sql`DATE(created_at)`)
      .orderBy(sql`DATE(created_at)`, 'asc')
      .execute();

    return results.map((row) => ({
      date: String(row.date),
      runs: Number(row.runs),
      successful: Number(row.successful),
      failed: Number(row.failed),
      spendMinor: Number(row.spend_minor),
    }));
  }

  /**
   * Get recent runs for a tenant (for dashboard).
   */
  async getRecent(
    tenantId: string,
    limit: number = 5,
    executor?: DbOrTx,
  ): Promise<RunSummaryDto[]> {
    const q = (executor ?? this.db).withSchema('app_control');

    const rows = await q
      .selectFrom('runs')
      .selectAll()
      .where('tenant_id', '=', tenantId)
      .orderBy('created_at', 'desc')
      .limit(limit)
      .execute();

    return rows.map((row) => {
      const createdAt = new Date(row.created_at);
      const updatedAt = new Date(row.updated_at);
      const durationMs = updatedAt.getTime() - createdAt.getTime();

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
        receiptId: row.receipt_id ?? null,
        createdAt: createdAt.toISOString(),
        updatedAt: updatedAt.toISOString(),
        durationMs: ActiveRunStatuses.has(row.status) ? undefined : durationMs,
        error: row.error
          ? {
              code: (row.error as Record<string, unknown>).code as string | undefined,
              message: (row.error as Record<string, unknown>).message as string | undefined,
            }
          : null,
      };
    });
  }

  /**
   * Get helper run counts for a tenant.
   */
  async getHelperStats(
    tenantId: string,
    limit: number = 5,
    executor?: DbOrTx,
  ): Promise<
    Array<{
      helperId: string;
      runCount: number;
      successCount: number;
      spendMinor: number;
    }>
  > {
    const q = (executor ?? this.db).withSchema('app_control');

    const results = await q
      .selectFrom('runs')
      .where('tenant_id', '=', tenantId)
      .select([
        'helper_id',
        sql<number>`COUNT(*)`.as('run_count'),
        sql<number>`COUNT(*) FILTER (WHERE status = 'succeeded')`.as('success_count'),
        sql<number>`COALESCE(SUM(price_minor), 0)`.as('spend_minor'),
      ])
      .groupBy('helper_id')
      .orderBy(sql`COUNT(*)`, 'desc')
      .limit(limit)
      .execute();

    return results.map((row) => ({
      helperId: row.helper_id,
      runCount: Number(row.run_count),
      successCount: Number(row.success_count),
      spendMinor: Number(row.spend_minor),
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
      priceMinor: Number(row.price_minor),
      currency: row.currency,
      integrationKeyId: row.integration_key_id ?? null,
      inputs: (row.inputs as Record<string, unknown>) ?? {},
      policySnapshot: (row.policy_snapshot as Record<string, unknown>) ?? null,
      error: (row.error as Record<string, unknown>) ?? null,
      outputs: (row.outputs as Record<string, unknown>) ?? {},
      receiptId: row.receipt_id ?? null,
      hostId: row.host_id ?? null,
      parentRunId: row.parent_run_id ?? null,
      runGroupId: row.run_group_id ?? null,
      runDepth: Number(row.run_depth ?? 0),
      createdAt: new Date(row.created_at),
      updatedAt: new Date(row.updated_at),
      platformCostMinor: Number(row.platform_cost_minor ?? 0),
    };
  }
}
