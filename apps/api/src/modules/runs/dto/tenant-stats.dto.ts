import { IsString, IsOptional, IsDateString } from 'class-validator';

/**
 * Query parameters for tenant stats endpoint.
 */
export class TenantStatsQueryDto {
  @IsString()
  tenantId!: string;

  @IsOptional()
  @IsDateString()
  startDate?: string;

  @IsOptional()
  @IsDateString()
  endDate?: string;
}

/**
 * Aggregated statistics for a tenant's run activity.
 */
export interface TenantStatsDto {
  tenantId: string;
  period: {
    startDate: string;
    endDate: string;
  };
  
  // Run counts
  totalRuns: number;
  successfulRuns: number;
  failedRuns: number;
  pendingRuns: number;
  runningRuns: number;
  cancelledRuns: number;
  
  // Derived metrics
  successRate: number; // Percentage 0-100
  
  // Financial
  totalSpendMinor: number;
  currency: string;
  
  // Performance
  avgDurationMs: number;
  p95DurationMs: number;
  
  // Breakdown by helper (top 5)
  topHelpers: Array<{
    helperId: string;
    helperName: string;
    runCount: number;
    successRate: number;
    spendMinor: number;
  }>;
  
  // Daily trend (last 7 days)
  dailyTrend: Array<{
    date: string;
    runs: number;
    successful: number;
    failed: number;
    spendMinor: number;
  }>;
  
  // Comparison to previous period
  comparison: {
    runsChange: number; // Percentage change
    successRateChange: number;
    spendChange: number;
  };
}

/**
 * Lightweight stats for dashboard overview.
 */
export interface DashboardStatsDto {
  totalRuns: number;
  runsToday: number;
  successRate: number;
  activeHelpers: number;
  totalSpendMinor: number;
  currency: string;
  
  // Changes from previous period
  runsTrend: number; // Percentage
  successRateTrend: number;
  
  // Recent activity
  recentRuns: Array<{
    runId: string;
    helperId: string;
    helperName: string;
    status: string;
    createdAt: string;
    durationMs?: number;
  }>;
}

