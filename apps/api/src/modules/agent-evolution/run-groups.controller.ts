import {
  Controller,
  ForbiddenException,
  Get,
  NotFoundException,
  Param,
  Query,
  UseGuards,
} from '@nestjs/common';
import type { Kysely } from 'kysely';
import { Inject } from '@nestjs/common';

import type { AppControlDatabase } from '../../database';
import { CONTROL_DB_KYSELY } from '../../database';
import { ClerkAuthGuard } from '../auth/clerk-auth.guard';
import {
  TenantGuard,
  TenantContext,
  TenantParam,
  type TenantContextPayload,
} from '../tenant';

@Controller('run-groups')
@UseGuards(ClerkAuthGuard, TenantGuard)
export class RunGroupsController {
  constructor(@Inject(CONTROL_DB_KYSELY) private readonly db: Kysely<AppControlDatabase>) {}

  /**
   * Get the execution tree for a run group.
   * Shows all runs in a delegation tree with their statuses, costs, and receipt IDs.
   */
  @Get(':runGroupId')
  @TenantParam('tenantId')
  async getRunGroup(
    @Param('runGroupId') runGroupId: string,
    @Query('tenantId') _tenantId: string,
    @TenantContext() ctx: TenantContextPayload,
  ) {
    const q = this.db.withSchema('app_control');

    const runs = await q
      .selectFrom('runs')
      .select([
        'run_id',
        'tenant_id',
        'helper_id',
        'helper_version',
        'surface',
        'status',
        'price_minor',
        'currency',
        'platform_cost_minor',
        'receipt_id',
        'parent_run_id',
        'run_group_id',
        'run_depth',
        'created_at',
        'updated_at',
        'error',
      ])
      .where('run_group_id', '=', runGroupId)
      .orderBy('run_depth', 'asc')
      .orderBy('created_at', 'asc')
      .execute();

    if (runs.length === 0) {
      throw new NotFoundException(`Run group ${runGroupId} not found`);
    }

    const rootRun = runs.find((r) => r.run_depth === 0);
    if (rootRun && rootRun.tenant_id !== ctx.tenantId) {
      throw new ForbiddenException(`Run group ${runGroupId} does not belong to tenant ${ctx.tenantId}`);
    }

    const totalCostMinor = runs.reduce((sum, r) => sum + (r.price_minor ?? 0), 0);
    const allSucceeded = runs.every((r) => r.status === 'succeeded');
    const anyFailed = runs.some((r) => r.status === 'failed');
    const anyRunning = runs.some(
      (r) => r.status === 'running' || r.status === 'pending' ||
             r.status === 'awaiting_interaction' || r.status === 'awaiting_sub_agent',
    );

    let groupStatus: string;
    if (anyRunning) groupStatus = 'running';
    else if (allSucceeded) groupStatus = 'succeeded';
    else if (anyFailed) groupStatus = 'partially_failed';
    else groupStatus = 'failed';

    const rootCreated = rootRun ? new Date(rootRun.created_at) : new Date();
    const lastUpdated = runs.reduce<Date>(
      (latest, r) => {
        const t = new Date(r.updated_at);
        return t > latest ? t : latest;
      },
      rootCreated,
    );

    return {
      runGroupId,
      rootRunId: rootRun?.run_id ?? runs[0]!.run_id,
      status: groupStatus,
      totalCostMinor,
      totalDurationMs: lastUpdated.getTime() - rootCreated.getTime(),
      runCount: runs.length,
      maxDepth: Math.max(...runs.map((r) => r.run_depth)),
      runs: runs.map((r) => ({
        runId: r.run_id,
        helperId: r.helper_id,
        helperVersion: r.helper_version,
        status: r.status,
        priceMinor: r.price_minor,
        platformCostMinor: r.platform_cost_minor,
        receiptId: r.receipt_id,
        parentRunId: r.parent_run_id,
        depth: r.run_depth,
        error: r.error
          ? {
              reason: (r.error as Record<string, unknown>).reason,
              message: (r.error as Record<string, unknown>).message,
            }
          : null,
        createdAt: new Date(r.created_at).toISOString(),
        updatedAt: new Date(r.updated_at).toISOString(),
      })),
    };
  }
}
