'use client';

import { useState } from 'react';
import {
  Badge,
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  Progress,
  Skeleton,
  Tabs,
  TabsList,
  TabsTrigger,
  cn,
} from '@ac/ui';
import {
  AlertCircle,
  ArrowDown,
  ArrowUp,
  BarChart3,
  Calendar,
  Layers,
  Minus,
  Target,
} from 'lucide-react';

import {
  useUsageBreakdown,
  type UsageBreakdownItem,
  type UsageGroupBy,
} from '../hooks/use-billing-v2';
import { formatCredits } from '../utils';

// ============================================================================
// Types
// ============================================================================

interface UsageBreakdownCardProps {
  className?: string;
}

type TimePeriod = '7d' | '30d' | '90d';

// ============================================================================
// Period Selector
// ============================================================================

const periods: { value: TimePeriod; label: string }[] = [
  { value: '7d', label: '7 days' },
  { value: '30d', label: '30 days' },
  { value: '90d', label: '90 days' },
];

function getPeriodDates(period: TimePeriod): { startDate: string; endDate: string } {
  const now = new Date();
  const endDate = now.toISOString();

  const daysMap: Record<TimePeriod, number> = {
    '7d': 7,
    '30d': 30,
    '90d': 90,
  };

  const startDate = new Date(now.getTime() - daysMap[period] * 24 * 60 * 60 * 1000).toISOString();

  return { startDate, endDate };
}

// ============================================================================
// Group By Tabs
// ============================================================================

const groupByOptions: { value: UsageGroupBy; label: string; icon: typeof Target }[] = [
  { value: 'helper', label: 'By Helper', icon: Target },
  { value: 'surface', label: 'By Surface', icon: Layers },
  { value: 'day', label: 'By Day', icon: Calendar },
];

// ============================================================================
// Change Indicator
// ============================================================================

function ChangeIndicator({ change }: { change: number }) {
  if (change === 0) {
    return (
      <span className="flex items-center text-sm text-muted-foreground">
        <Minus className="h-3 w-3 mr-1" />
        No change
      </span>
    );
  }

  const isPositive = change > 0;

  return (
    <span
      className={cn(
        'flex items-center text-sm',
        isPositive ? 'text-destructive' : 'text-success',
      )}
    >
      {isPositive ? (
        <ArrowUp className="h-3 w-3 mr-1" />
      ) : (
        <ArrowDown className="h-3 w-3 mr-1" />
      )}
      {Math.abs(change)}%
    </span>
  );
}

// ============================================================================
// Breakdown Item
// ============================================================================

function BreakdownItemRow({ item, maxSpend }: { item: UsageBreakdownItem; maxSpend: number }) {
  const widthPercent = maxSpend > 0 ? (item.spendMinor / maxSpend) * 100 : 0;
  const successRate = item.runCount > 0 ? Math.round((item.successCount / item.runCount) * 100) : 0;

  return (
    <div className="space-y-2 p-3 border rounded-lg hover:bg-muted/50 transition-colors">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <span className="font-medium truncate max-w-[200px]" title={item.label}>
            {item.label}
          </span>
          <Badge variant="outline" className="text-xs">
            {item.runCount} runs
          </Badge>
        </div>
        <span className="font-mono font-medium">
          {formatCredits(item.spendMinor, 'USD')}
        </span>
      </div>

      <div className="flex items-center gap-4">
        <div className="flex-1">
          <div className="h-1.5 bg-muted rounded-full overflow-hidden">
            <div
              className="h-full bg-primary rounded-full transition-all"
              style={{ width: `${widthPercent}%` }}
            />
          </div>
        </div>
        <div className="flex items-center gap-4 text-xs text-muted-foreground">
          <span>{item.percentOfTotal}% of total</span>
          <span className="flex items-center gap-1">
            <span
              className={cn(
                'h-2 w-2 rounded-full',
                successRate >= 90
                  ? 'bg-success'
                  : successRate >= 70
                    ? 'bg-warning'
                    : 'bg-destructive',
              )}
            />
            {successRate}% success
          </span>
        </div>
      </div>
    </div>
  );
}

// ============================================================================
// Summary Stats
// ============================================================================

function SummaryStats({
  totalSpend,
  totalRuns,
  currency,
  comparison,
}: {
  totalSpend: number;
  totalRuns: number;
  currency: string;
  comparison: {
    previousPeriodSpendMinor: number;
    spendChangePercent: number;
    previousPeriodRuns: number;
    runsChangePercent: number;
  };
}) {
  return (
    <div className="grid gap-4 md:grid-cols-2 mb-6">
      <div className="p-4 bg-muted/50 rounded-lg">
        <div className="flex items-center justify-between mb-1">
          <span className="text-sm text-muted-foreground">Total Spend</span>
          <ChangeIndicator change={comparison.spendChangePercent} />
        </div>
        <p className="text-2xl font-bold font-mono">
          {formatCredits(totalSpend, currency)}
        </p>
        <p className="text-xs text-muted-foreground mt-1">
          vs {formatCredits(comparison.previousPeriodSpendMinor, currency)} previous period
        </p>
      </div>

      <div className="p-4 bg-muted/50 rounded-lg">
        <div className="flex items-center justify-between mb-1">
          <span className="text-sm text-muted-foreground">Total Runs</span>
          <ChangeIndicator change={comparison.runsChangePercent} />
        </div>
        <p className="text-2xl font-bold">{totalRuns.toLocaleString()}</p>
        <p className="text-xs text-muted-foreground mt-1">
          vs {comparison.previousPeriodRuns.toLocaleString()} previous period
        </p>
      </div>
    </div>
  );
}

// ============================================================================
// Skeleton Loader
// ============================================================================

function UsageBreakdownSkeleton() {
  return (
    <div className="space-y-6">
      <div className="grid gap-4 md:grid-cols-2">
        <Skeleton className="h-24" />
        <Skeleton className="h-24" />
      </div>
      <div className="space-y-3">
        {Array.from({ length: 5 }).map((_, i) => (
          <Skeleton key={i} className="h-16" />
        ))}
      </div>
    </div>
  );
}

// ============================================================================
// Empty State
// ============================================================================

function EmptyState() {
  return (
    <div className="flex flex-col items-center justify-center py-12 text-center">
      <div className="h-12 w-12 rounded-full bg-muted flex items-center justify-center mb-4">
        <BarChart3 className="h-6 w-6 text-muted-foreground" />
      </div>
      <h3 className="text-lg font-medium">No usage data yet</h3>
      <p className="text-sm text-muted-foreground mt-1 max-w-sm">
        Start running helpers to see your usage breakdown here.
      </p>
    </div>
  );
}

// ============================================================================
// Error State
// ============================================================================

function ErrorState({ onRetry }: { onRetry: () => void }) {
  return (
    <div className="flex flex-col items-center justify-center py-12 text-center">
      <div className="h-12 w-12 rounded-full bg-destructive/10 flex items-center justify-center mb-4">
        <AlertCircle className="h-6 w-6 text-destructive" />
      </div>
      <h3 className="text-lg font-medium">Failed to load usage breakdown</h3>
      <p className="text-sm text-muted-foreground mt-1 mb-4">
        There was an error loading your usage data.
      </p>
      <Button variant="outline" size="sm" onClick={onRetry}>
        Try again
      </Button>
    </div>
  );
}

// ============================================================================
// Main Component
// ============================================================================

export function UsageBreakdownCard({ className }: UsageBreakdownCardProps) {
  const [period, setPeriod] = useState<TimePeriod>('30d');
  const [groupBy, setGroupBy] = useState<UsageGroupBy>('helper');

  const { startDate, endDate } = getPeriodDates(period);

  const { data, isLoading, error, refetch } = useUsageBreakdown({
    startDate,
    endDate,
    groupBy,
  });

  const maxSpend =
    data?.breakdown.reduce((max, item) => Math.max(max, item.spendMinor), 0) ?? 0;

  return (
    <Card className={cn(className)}>
      <CardHeader>
        <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4">
          <div>
            <CardTitle className="flex items-center gap-2">
              <BarChart3 className="h-5 w-5" />
              Usage Breakdown
            </CardTitle>
            <CardDescription>
              Detailed analysis of your usage and spend.
            </CardDescription>
          </div>

          <div className="flex items-center gap-2">
            {/* Period Selector */}
            <div className="flex gap-1">
              {periods.map((p) => (
                <Button
                  key={p.value}
                  variant={period === p.value ? 'default' : 'ghost'}
                  size="sm"
                  onClick={() => setPeriod(p.value)}
                >
                  {p.label}
                </Button>
              ))}
            </div>
          </div>
        </div>

        {/* Group By Tabs */}
        <Tabs value={groupBy} onValueChange={(v) => setGroupBy(v as UsageGroupBy)}>
          <TabsList className="w-full md:w-auto">
            {groupByOptions.map((opt) => {
              const Icon = opt.icon;
              return (
                <TabsTrigger key={opt.value} value={opt.value} className="gap-1.5">
                  <Icon className="h-4 w-4" />
                  {opt.label}
                </TabsTrigger>
              );
            })}
          </TabsList>
        </Tabs>
      </CardHeader>

      <CardContent>
        {isLoading && <UsageBreakdownSkeleton />}

        {error && <ErrorState onRetry={() => refetch()} />}

        {!isLoading && !error && data && data.breakdown.length === 0 && <EmptyState />}

        {!isLoading && !error && data && data.breakdown.length > 0 && (
          <>
            {/* Summary Stats */}
            <SummaryStats
              totalSpend={data.totalSpendMinor}
              totalRuns={data.totalRuns}
              currency={data.currency}
              comparison={data.comparison}
            />

            {/* Breakdown List */}
            <div className="space-y-3">
              {data.breakdown.map((item) => (
                <BreakdownItemRow key={item.key} item={item} maxSpend={maxSpend} />
              ))}
            </div>
          </>
        )}
      </CardContent>
    </Card>
  );
}

export default UsageBreakdownCard;

