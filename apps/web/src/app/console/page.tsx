'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';

import type { RunStatus } from '@ac/api-client';
import {
  Alert,
  AlertDescription,
  AlertTitle,
  Badge,
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  PageHeader,
  Skeleton,
} from '@ac/ui';
import {
  AlertCircle,
  ArrowRight,
  ArrowUpRight,
  ArrowDownRight,
  CheckCircle2,
  Clock,
  CreditCard,
  FileText,
  Loader2,
  Package,
  Play,
  RefreshCw,
  TrendingUp,
  XCircle,
} from 'lucide-react';

import { useDashboardStats } from '@/features/console/hooks/use-stats';
import { useAuthStore } from '@/stores';

// ============================================================================
// Components
// ============================================================================

interface StatCardProps {
  title: string;
  value: string | number;
  change?: number;
  changeLabel?: string;
  icon: React.ReactNode;
  loading?: boolean;
}

function StatCard({ title, value, change, changeLabel = 'from last period', icon, loading }: StatCardProps) {
  if (loading) {
    return (
      <Card>
        <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
          <Skeleton className="h-4 w-20" />
          <Skeleton className="h-4 w-4" />
        </CardHeader>
        <CardContent>
          <Skeleton className="h-8 w-24 mb-1" />
          <Skeleton className="h-3 w-32" />
        </CardContent>
      </Card>
    );
  }

  return (
    <Card>
      <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
        <CardTitle className="text-sm font-medium">{title}</CardTitle>
        <div className="h-4 w-4 text-muted-foreground">{icon}</div>
      </CardHeader>
      <CardContent>
        <div className="text-2xl font-bold">{value}</div>
        {change !== undefined && (
          <p className="text-xs text-muted-foreground flex items-center gap-1">
            {change > 0 ? (
              <ArrowUpRight className="h-3 w-3 text-green-500" />
            ) : change < 0 ? (
              <ArrowDownRight className="h-3 w-3 text-red-500" />
            ) : null}
            <span className={change > 0 ? 'text-green-600' : change < 0 ? 'text-red-600' : ''}>
              {change > 0 ? '+' : ''}{change}%
            </span>
            {' '}
            <span>{changeLabel}</span>
          </p>
        )}
      </CardContent>
    </Card>
  );
}

const statusIcons: Record<RunStatus, React.ReactNode> = {
  pending: <Clock className="h-3 w-3 text-muted-foreground" />,
  running: <Loader2 className="h-3 w-3 animate-spin text-blue-500" />,
  succeeded: <CheckCircle2 className="h-3 w-3 text-green-500" />,
  failed: <XCircle className="h-3 w-3 text-red-500" />,
  cancelled: <AlertCircle className="h-3 w-3 text-muted-foreground" />,
};

function formatDuration(ms: number | undefined): string {
  if (!ms) return '-';
  if (ms < 1000) return `${ms}ms`;
  if (ms < 60000) return `${(ms / 1000).toFixed(1)}s`;
  return `${Math.floor(ms / 60000)}m ${Math.floor((ms % 60000) / 1000)}s`;
}

function formatRelativeTime(dateString: string): string {
  const date = new Date(dateString);
  const now = new Date();
  const diffMs = now.getTime() - date.getTime();
  const diffSec = Math.floor(diffMs / 1000);
  const diffMin = Math.floor(diffSec / 60);
  const diffHour = Math.floor(diffMin / 60);
  const diffDay = Math.floor(diffHour / 24);

  if (diffSec < 60) return 'Just now';
  if (diffMin < 60) return `${diffMin}m ago`;
  if (diffHour < 24) return `${diffHour}h ago`;
  if (diffDay < 7) return `${diffDay}d ago`;

  return date.toLocaleDateString();
}

function formatPrice(minor: number, currency: string): string {
  return new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency,
    minimumFractionDigits: 2,
  }).format(minor / 100);
}

// ============================================================================
// Page Component
// ============================================================================

export default function ConsoleDashboardPage() {
  const router = useRouter();
  const { currentTenant } = useAuthStore();
  const { data, isLoading, error, refetch, isRefetching } = useDashboardStats();

  if (!currentTenant) {
    return (
      <div className="space-y-8">
        <PageHeader
          title="Dashboard"
          description="Welcome to your workspace dashboard."
        />
        <Alert>
          <AlertCircle className="h-4 w-4" />
          <AlertTitle>No workspace selected</AlertTitle>
          <AlertDescription>
            Please select or create a workspace to view your dashboard.
          </AlertDescription>
        </Alert>
      </div>
    );
  }

  if (error) {
    return (
      <div className="space-y-8">
        <PageHeader
          title="Dashboard"
          description={`Welcome back, ${currentTenant.name}!`}
        />
        <Alert variant="destructive">
          <AlertCircle className="h-4 w-4" />
          <AlertTitle>Error loading dashboard</AlertTitle>
          <AlertDescription>
            {error.message}
            <Button
              variant="outline"
              size="sm"
              className="ml-4"
              onClick={() => refetch()}
            >
              Try again
            </Button>
          </AlertDescription>
        </Alert>
      </div>
    );
  }

  return (
    <div className="space-y-8">
      <PageHeader
        title="Dashboard"
        description={`Welcome back! Here's an overview of ${currentTenant.name}'s activity.`}
        actions={
          <div className="flex items-center gap-2">
            <Button
              variant="outline"
              size="sm"
              onClick={() => refetch()}
              disabled={isRefetching}
            >
              {isRefetching ? (
                <Loader2 className="mr-2 h-4 w-4 animate-spin" />
              ) : (
                <RefreshCw className="mr-2 h-4 w-4" />
              )}
              Refresh
            </Button>
            <Button asChild>
              <Link href="/console/helpers">
                Run a Helper
                <ArrowRight className="ml-2 h-4 w-4" />
              </Link>
            </Button>
          </div>
        }
      />

      {/* Stats Grid */}
      <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-4">
        <StatCard
          title="Total Runs"
          value={isLoading ? '-' : (data?.totalRuns ?? 0).toLocaleString()}
          change={data?.runsTrend}
          changeLabel="vs yesterday"
          icon={<Play className="h-4 w-4" />}
          loading={isLoading}
        />
        <StatCard
          title="Active Helpers"
          value={isLoading ? '-' : (data?.activeHelpers ?? 0).toString()}
          icon={<Package className="h-4 w-4" />}
          loading={isLoading}
        />
        <StatCard
          title="Success Rate"
          value={isLoading ? '-' : `${data?.successRate ?? 0}%`}
          change={data?.successRateTrend}
          changeLabel="vs yesterday"
          icon={<TrendingUp className="h-4 w-4" />}
          loading={isLoading}
        />
        <StatCard
          title="Total Spend"
          value={isLoading ? '-' : formatPrice(data?.totalSpendMinor ?? 0, data?.currency ?? 'USD')}
          icon={<CreditCard className="h-4 w-4" />}
          loading={isLoading}
        />
      </div>

      {/* Recent Runs & Quick Actions */}
      <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-7">
        {/* Recent Runs */}
        <Card className="lg:col-span-4">
          <CardHeader>
            <div className="flex items-center justify-between">
              <div>
                <CardTitle>Recent Runs</CardTitle>
                <CardDescription>
                  Your most recent helper executions
                </CardDescription>
              </div>
              <Button variant="outline" size="sm" asChild>
                <Link href="/console/runs">View all</Link>
              </Button>
            </div>
          </CardHeader>
          <CardContent>
            {isLoading ? (
              <div className="space-y-4">
                {Array.from({ length: 4 }).map((_, i) => (
                  <div key={i} className="flex items-center justify-between pb-4 border-b last:border-0 last:pb-0">
                    <div className="space-y-2">
                      <Skeleton className="h-4 w-32" />
                      <Skeleton className="h-3 w-24" />
                    </div>
                    <div className="flex items-center gap-4">
                      <Skeleton className="h-4 w-12" />
                      <Skeleton className="h-6 w-20" />
                    </div>
                  </div>
                ))}
              </div>
            ) : !data?.recentRuns?.length ? (
              <div className="flex flex-col items-center justify-center py-8 text-center">
                <Play className="h-8 w-8 text-muted-foreground mb-3" />
                <p className="text-muted-foreground">No runs yet</p>
                <Button variant="outline" size="sm" className="mt-4" asChild>
                  <Link href="/console/helpers">Run your first helper</Link>
                </Button>
              </div>
            ) : (
              <div className="space-y-4">
                {data.recentRuns.map((run) => (
                  <Link
                    key={run.runId}
                    href={`/console/runs/${run.runId}`}
                    className="flex items-center justify-between pb-4 border-b last:border-0 last:pb-0 group hover:bg-muted/50 -mx-2 px-2 py-2 rounded-lg transition-colors"
                  >
                    <div className="space-y-1">
                      <p className="text-sm font-medium leading-none group-hover:text-primary transition-colors">
                        {run.helperName}
                      </p>
                      <p className="text-sm text-muted-foreground">
                        {run.createdAt ? formatRelativeTime(run.createdAt) : '--'}
                      </p>
                    </div>
                    <div className="flex items-center gap-4">
                      <span className="text-sm text-muted-foreground tabular-nums">
                        {formatDuration(run.durationMs)}
                      </span>
                      <Badge
                        variant={run.status === 'succeeded' ? 'outline' : run.status === 'failed' ? 'destructive' : 'secondary'}
                        className="gap-1"
                      >
                        {statusIcons[run.status as RunStatus]}
                        <span className="capitalize">{run.status}</span>
                      </Badge>
                    </div>
                  </Link>
                ))}
              </div>
            )}
          </CardContent>
        </Card>

        {/* Quick Actions */}
        <Card className="lg:col-span-3">
          <CardHeader>
            <CardTitle>Quick Actions</CardTitle>
            <CardDescription>Common tasks and shortcuts</CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            <Button variant="outline" className="w-full justify-start" asChild>
              <Link href="/console/helpers">
                <Play className="mr-2 h-4 w-4" />
                Run a Helper
              </Link>
            </Button>
            <Button variant="outline" className="w-full justify-start" asChild>
              <Link href="/console/runs">
                <FileText className="mr-2 h-4 w-4" />
                View All Runs
              </Link>
            </Button>
            <Button variant="outline" className="w-full justify-start" asChild>
              <Link href="/marketplace">
                <Package className="mr-2 h-4 w-4" />
                Browse Marketplace
              </Link>
            </Button>
            <Button variant="outline" className="w-full justify-start" asChild>
              <Link href="/console/settings/team">
                <TrendingUp className="mr-2 h-4 w-4" />
                Manage Team
              </Link>
            </Button>
          </CardContent>
        </Card>
      </div>

      {/* Today's Summary */}
      {data && (data.runsToday ?? 0) > 0 && (
        <Card>
          <CardHeader>
            <CardTitle>Today's Summary</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="grid gap-4 md:grid-cols-3">
              <div>
                <div className="text-2xl font-bold">{data.runsToday ?? 0}</div>
                <p className="text-sm text-muted-foreground">Runs today</p>
              </div>
              <div>
                <div className="text-2xl font-bold">{data.successRate ?? 0}%</div>
                <p className="text-sm text-muted-foreground">Success rate</p>
              </div>
              <div>
                <div className="text-2xl font-bold">{data.activeHelpers ?? 0}</div>
                <p className="text-sm text-muted-foreground">Active helpers</p>
              </div>
            </div>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
