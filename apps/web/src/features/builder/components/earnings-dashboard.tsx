'use client';

import Link from 'next/link';
import {
  Badge,
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  Progress,
  Separator,
  cn,
} from '@ac/ui';
import {
  useBuilderDashboard,
  useDashboardLink,
} from '@/features/console/hooks/use-builder';
import {
  formatEarnings,
  getBuilderOnboardingStatus,
  type HelperEarningsStats,
  type TransferSummary,
} from '@ac/api-client';
import {
  AlertCircle,
  ArrowUpRight,
  Clock,
  DollarSign,
  ExternalLink,
  Loader2,
  Package,
  TrendingDown,
  TrendingUp,
  Wallet,
} from 'lucide-react';

// ============================================================================
// Stat Card Component
// ============================================================================

interface StatCardProps {
  title: string;
  value: string;
  description?: string;
  icon: React.ReactNode;
  trend?: number;
  className?: string;
}

function StatCard({ title, value, description, icon, trend, className }: StatCardProps) {
  return (
    <Card className={className}>
      <CardHeader className="flex flex-row items-center justify-between pb-2">
        <CardDescription>{title}</CardDescription>
        {icon}
      </CardHeader>
      <CardContent>
        <div className="text-2xl font-bold font-mono">{value}</div>
        {description && (
          <p className="text-xs text-muted-foreground mt-1">{description}</p>
        )}
        {trend !== undefined && (
          <div
            className={cn(
              'flex items-center gap-1 mt-2 text-sm',
              trend >= 0 ? 'text-success' : 'text-destructive',
            )}
          >
            {trend >= 0 ? (
              <TrendingUp className="h-4 w-4" />
            ) : (
              <TrendingDown className="h-4 w-4" />
            )}
            <span>{Math.abs(trend)}% vs last period</span>
          </div>
        )}
      </CardContent>
    </Card>
  );
}

// ============================================================================
// Recent Transfers Component
// ============================================================================

interface RecentTransfersProps {
  transfers?: TransferSummary[];
}

function RecentTransfers({ transfers }: RecentTransfersProps) {
  const items = transfers ?? [];

  if (items.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center py-8 text-center">
        <Clock className="h-12 w-12 text-muted-foreground/50 mb-4" />
        <p className="text-muted-foreground">No payouts yet</p>
        <p className="text-sm text-muted-foreground mt-1">
          Payouts will appear here when your helpers are used.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-3">
      {items.map((transfer, index) => (
        <div
          key={transfer.transferId ?? `transfer-${index}`}
          className="flex items-center justify-between p-3 rounded-lg border"
        >
          <div className="flex items-center gap-3">
            <div className="p-2 bg-success/10 rounded-full">
              <DollarSign className="h-4 w-4 text-success" />
            </div>
            <div>
              <p className="text-sm font-medium">
                {transfer.description || 'Payout'}
              </p>
              <p className="text-xs text-muted-foreground">
                {transfer.createdAt
                  ? new Date(transfer.createdAt).toLocaleDateString()
                  : '--'}
              </p>
            </div>
          </div>
          <div className="text-right">
            <p className="font-mono text-sm font-medium text-success">
              +
              {formatEarnings(
                transfer.amountMinor ?? 0,
                transfer.currency ?? 'USD',
              )}
            </p>
            <Badge variant="secondary" className="text-xs">
              {transfer.status ?? 'pending'}
            </Badge>
          </div>
        </div>
      ))}
    </div>
  );
}

// ============================================================================
// Helper Stats Component
// ============================================================================

interface HelperStatsProps {
  stats?: HelperEarningsStats[];
}

function HelperStats({ stats }: HelperStatsProps) {
  const items = stats ?? [];

  if (items.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center py-8 text-center">
        <Package className="h-12 w-12 text-muted-foreground/50 mb-4" />
        <p className="text-muted-foreground">No helper earnings yet</p>
        <p className="text-sm text-muted-foreground mt-1">
          Publish helpers to start earning.
        </p>
        <Button asChild variant="outline" className="mt-4">
          <Link href="/console/builder/new">Create Helper</Link>
        </Button>
      </div>
    );
  }

  const maxEarnings = Math.max(
    ...items.map((s) => s.totalEarningsMinor ?? 0),
    1,
  );

  return (
    <div className="space-y-4">
      {items.map((stat, index) => {
        const total = stat.totalEarningsMinor ?? 0;
        const percentage = (total / maxEarnings) * 100;
        return (
          <div
            key={stat.helperId ?? `helper-${index}`}
            className="space-y-2"
          >
            <div className="flex items-center justify-between text-sm">
              <span className="font-medium truncate max-w-[200px]">
                {stat.helperName ?? stat.helperId ?? 'Unnamed helper'}
              </span>
              <span className="font-mono">
                {formatEarnings(total, stat.currency ?? 'USD')}
              </span>
            </div>
            <div className="flex items-center gap-3">
              <Progress value={percentage} className="h-2 flex-1" />
              <span className="text-xs text-muted-foreground w-16 text-right">
                {stat.runCount} runs
              </span>
            </div>
          </div>
        );
      })}
    </div>
  );
}

// ============================================================================
// Main Dashboard Component
// ============================================================================

export function EarningsDashboard() {
  const { data, isLoading, error, refetch } = useBuilderDashboard({
    refetchInterval: 60000, // Refresh every minute
  });
  const getDashboard = useDashboardLink();

  if (isLoading) {
    return (
      <div className="flex items-center justify-center py-16">
        <Loader2 className="h-8 w-8 animate-spin text-muted-foreground" />
      </div>
    );
  }

  if (error) {
    return (
      <Card className="border-destructive/50">
        <CardContent className="flex flex-col items-center justify-center py-12 text-center">
          <AlertCircle className="h-12 w-12 text-destructive mb-4" />
          <p className="text-lg font-medium">Failed to load dashboard</p>
          <p className="text-muted-foreground mt-1">{error.message}</p>
          <Button variant="outline" className="mt-4" onClick={() => refetch()}>
            Retry
          </Button>
        </CardContent>
      </Card>
    );
  }

  if (!data) return null;

  const earnings = data.earnings ?? {};
  const account = data.account;
  const recentTransfers = data.recentTransfers ?? [];
  const helperStats = data.helperStats ?? [];
  const periodComparison = data.periodComparison;

  const status: ReturnType<typeof getBuilderOnboardingStatus> = account
    ? getBuilderOnboardingStatus(account)
    : 'not_started';
  const canReceivePayouts = status === 'complete';

  const handleOpenDashboard = async () => {
    try {
      const result = await getDashboard.mutateAsync();
      window.open(result.url, '_blank');
    } catch (error) {
      console.error('Failed to get dashboard link:', error);
    }
  };

  return (
    <div className="space-y-6">
      {/* Header Actions */}
      {canReceivePayouts && (
        <div className="flex justify-end">
          <Button
            variant="outline"
            onClick={handleOpenDashboard}
            disabled={getDashboard.isPending}
          >
            {getDashboard.isPending ? (
              <Loader2 className="mr-2 h-4 w-4 animate-spin" />
            ) : (
              <ExternalLink className="mr-2 h-4 w-4" />
            )}
            Open Stripe Dashboard
          </Button>
        </div>
      )}

      {/* Stats Grid */}
      <div className="grid gap-4 md:grid-cols-4">
        <StatCard
          title="Available Balance"
          value={formatEarnings(
            earnings.availableBalanceMinor ?? 0,
            earnings.currency ?? 'USD',
          )}
          description="Ready for payout"
          icon={<Wallet className="h-4 w-4 text-muted-foreground" />}
        />

        <StatCard
          title="Pending"
          value={formatEarnings(
            earnings.pendingBalanceMinor ?? 0,
            earnings.currency ?? 'USD',
          )}
          description="Processing"
          icon={<Clock className="h-4 w-4 text-muted-foreground" />}
        />

        <StatCard
          title="This Period"
          value={formatEarnings(
            periodComparison?.currentPeriodEarningsMinor ?? 0,
            earnings.currency ?? 'USD',
          )}
          description="Last 30 days"
          icon={<TrendingUp className="h-4 w-4 text-muted-foreground" />}
          trend={periodComparison?.changePercent}
        />

        <StatCard
          title="Lifetime Earnings"
          value={formatEarnings(
            earnings.lifetimeEarningsMinor ?? 0,
            earnings.currency ?? 'USD',
          )}
          description={`${formatEarnings(
            earnings.lifetimePayoutsMinor ?? 0,
            earnings.currency ?? 'USD',
          )} paid out`}
          icon={<DollarSign className="h-4 w-4 text-muted-foreground" />}
        />
      </div>

      {/* Main Content */}
      <div className="grid gap-6 lg:grid-cols-2">
        {/* Helper Earnings */}
        <Card>
          <CardHeader>
            <CardTitle>Top Helpers</CardTitle>
            <CardDescription>Earnings by helper (all time)</CardDescription>
          </CardHeader>
          <CardContent>
            <HelperStats stats={helperStats} />
          </CardContent>
        </Card>

        {/* Recent Payouts */}
        <Card>
          <CardHeader className="flex flex-row items-center justify-between">
            <div>
              <CardTitle>Recent Payouts</CardTitle>
            <CardDescription>Last 5 transfers</CardDescription>
          </div>
            {recentTransfers.length > 0 && (
              <Button variant="ghost" size="sm" asChild>
                <Link href="/console/settings/earnings/history">
                  View All
                  <ArrowUpRight className="ml-1 h-3 w-3" />
                </Link>
              </Button>
            )}
          </CardHeader>
          <CardContent>
            <RecentTransfers transfers={recentTransfers} />
          </CardContent>
        </Card>
      </div>
    </div>
  );
}

export default EarningsDashboard;
