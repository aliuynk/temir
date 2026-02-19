import { Controller, ForbiddenException, Get, Query, UseGuards } from '@nestjs/common';

import { ClerkAuthGuard } from '../auth/clerk-auth.guard';
import { TenantGuard, TenantContext, TenantParam, type TenantContextPayload } from '../tenant';
import { TenantStatsQueryDto } from './dto/tenant-stats.dto';
import type { DashboardStatsDto, TenantStatsDto } from './dto/tenant-stats.dto';
import { HelpersRepository } from './repositories/helpers.repository';
import { InstallsRepository } from './repositories/installs.repository';
import { RunsRepository } from './repositories/runs.repository';

/**
 * StatsController provides analytics endpoints for tenant dashboards.
 *
 * All endpoints are tenant-scoped and require authentication.
 */
@Controller('stats')
@UseGuards(ClerkAuthGuard, TenantGuard)
export class StatsController {
  constructor(
    private readonly runsRepo: RunsRepository,
    private readonly installsRepo: InstallsRepository,
    private readonly helpersRepo: HelpersRepository,
  ) {}

  /**
   * Get dashboard stats for a tenant.
   * Returns high-level metrics suitable for the console overview page.
   */
  @Get('dashboard')
  @TenantParam('tenantId')
  async getDashboardStats(
    @Query('tenantId') tenantId: string,
    @TenantContext() ctx: TenantContextPayload,
  ): Promise<DashboardStatsDto> {
    if (tenantId !== ctx.tenantId) {
      throw new ForbiddenException('Tenant mismatch');
    }

    // Get overall stats
    const now = new Date();
    const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    const startOfYesterday = new Date(startOfToday.getTime() - 24 * 60 * 60 * 1000);
    const thirtyDaysAgo = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000);

    // Parallel fetch for performance
    const [allTimeStats, todayStats, yesterdayStats, recentRuns, installs] = await Promise.all([
      this.runsRepo.getStats(tenantId),
      this.runsRepo.getStats(tenantId, startOfToday),
      this.runsRepo.getStats(tenantId, startOfYesterday, startOfToday),
      this.runsRepo.getRecent(tenantId, 5),
      this.installsRepo.findByTenantId(tenantId),
    ]);

    // Get helper names for recent runs
    const helperNames = new Map<string, string>();
    const helperIds = [...new Set(recentRuns.map((r) => r.helperId))];

    for (const helperId of helperIds) {
      try {
        const helper = await this.helpersRepo.findLatestAccessible(helperId, ctx.tenantId);
        if (helper?.manifest) {
          const manifest = helper.manifest as { name?: string };
          helperNames.set(helperId, manifest.name ?? helperId);
        }
      } catch {
        helperNames.set(helperId, helperId);
      }
    }

    // Calculate trends (vs yesterday)
    const runsTrend =
      yesterdayStats.totalRuns > 0
        ? Math.round(
            ((todayStats.totalRuns - yesterdayStats.totalRuns) / yesterdayStats.totalRuns) * 100,
          )
        : todayStats.totalRuns > 0
          ? 100
          : 0;

    const todaySuccessRate =
      todayStats.totalRuns > 0 ? (todayStats.successfulRuns / todayStats.totalRuns) * 100 : 0;
    const yesterdaySuccessRate =
      yesterdayStats.totalRuns > 0
        ? (yesterdayStats.successfulRuns / yesterdayStats.totalRuns) * 100
        : 0;
    const successRateTrend = Math.round(todaySuccessRate - yesterdaySuccessRate);

    // Count unique helpers with at least one install
    const activeHelpers = [...new Set(installs.map((i) => i.helper_id))].length;

    return {
      totalRuns: allTimeStats.totalRuns,
      runsToday: todayStats.totalRuns,
      successRate:
        allTimeStats.totalRuns > 0
          ? Math.round((allTimeStats.successfulRuns / allTimeStats.totalRuns) * 1000) / 10
          : 0,
      activeHelpers,
      totalSpendMinor: allTimeStats.totalSpendMinor,
      currency: 'USD', // TODO: Support multi-currency
      runsTrend,
      successRateTrend,
      recentRuns: recentRuns.map((run) => ({
        runId: run.runId,
        helperId: run.helperId,
        helperName: helperNames.get(run.helperId) ?? run.helperId,
        status: run.status,
        createdAt: run.createdAt,
        durationMs: run.durationMs,
      })),
    };
  }

  /**
   * Get detailed stats for a tenant with filtering.
   * Returns comprehensive metrics with breakdowns and trends.
   */
  @Get()
  @TenantParam('tenantId')
  async getTenantStats(
    @Query() query: TenantStatsQueryDto,
    @TenantContext() ctx: TenantContextPayload,
  ): Promise<TenantStatsDto> {
    if (query.tenantId !== ctx.tenantId) {
      throw new ForbiddenException('Tenant mismatch');
    }

    const now = new Date();
    const startDate = query.startDate
      ? new Date(query.startDate)
      : new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000);
    const endDate = query.endDate ? new Date(query.endDate) : now;

    // Calculate previous period for comparison
    const periodDuration = endDate.getTime() - startDate.getTime();
    const previousStartDate = new Date(startDate.getTime() - periodDuration);
    const previousEndDate = startDate;

    // Parallel fetch
    const [currentStats, previousStats, dailyTrend, topHelpersRaw] = await Promise.all([
      this.runsRepo.getStats(query.tenantId, startDate, endDate),
      this.runsRepo.getStats(query.tenantId, previousStartDate, previousEndDate),
      this.runsRepo.getDailyStats(query.tenantId, 7),
      this.runsRepo.getHelperStats(query.tenantId, 5),
    ]);

    // Get helper names for top helpers
    const helperNames = new Map<string, string>();
    for (const helper of topHelpersRaw) {
      try {
        const helperData = await this.helpersRepo.findLatestAccessible(
          helper.helperId,
          ctx.tenantId,
        );
        if (helperData?.manifest) {
          const manifest = helperData.manifest as { name?: string };
          helperNames.set(helper.helperId, manifest.name ?? helper.helperId);
        }
      } catch {
        helperNames.set(helper.helperId, helper.helperId);
      }
    }

    const topHelpers = topHelpersRaw.map((h) => ({
      helperId: h.helperId,
      helperName: helperNames.get(h.helperId) ?? h.helperId,
      runCount: h.runCount,
      successRate: h.runCount > 0 ? Math.round((h.successCount / h.runCount) * 1000) / 10 : 0,
      spendMinor: h.spendMinor,
    }));

    // Calculate comparisons
    const runsChange =
      previousStats.totalRuns > 0
        ? Math.round(
            ((currentStats.totalRuns - previousStats.totalRuns) / previousStats.totalRuns) * 100,
          )
        : currentStats.totalRuns > 0
          ? 100
          : 0;

    const currentSuccessRate =
      currentStats.totalRuns > 0 ? (currentStats.successfulRuns / currentStats.totalRuns) * 100 : 0;
    const previousSuccessRate =
      previousStats.totalRuns > 0
        ? (previousStats.successfulRuns / previousStats.totalRuns) * 100
        : 0;
    const successRateChange = Math.round((currentSuccessRate - previousSuccessRate) * 10) / 10;

    const spendChange =
      previousStats.totalSpendMinor > 0
        ? Math.round(
            ((currentStats.totalSpendMinor - previousStats.totalSpendMinor) /
              previousStats.totalSpendMinor) *
              100,
          )
        : currentStats.totalSpendMinor > 0
          ? 100
          : 0;

    return {
      tenantId: query.tenantId,
      period: {
        startDate: startDate.toISOString(),
        endDate: endDate.toISOString(),
      },
      totalRuns: currentStats.totalRuns,
      successfulRuns: currentStats.successfulRuns,
      failedRuns: currentStats.failedRuns,
      pendingRuns: currentStats.pendingRuns,
      runningRuns: currentStats.runningRuns,
      cancelledRuns: currentStats.cancelledRuns,
      successRate: Math.round(currentSuccessRate * 10) / 10,
      totalSpendMinor: currentStats.totalSpendMinor,
      currency: 'USD',
      avgDurationMs: currentStats.avgDurationMs,
      p95DurationMs: 0, // TODO: Implement P95 calculation
      topHelpers,
      dailyTrend,
      comparison: {
        runsChange,
        successRateChange,
        spendChange,
      },
    };
  }
}
