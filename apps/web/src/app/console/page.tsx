'use client';

import Link from 'next/link';

import type { RunStatus } from '@ac/api-client';
import {
  ActivityFeed,
  ActivityItem,
  ActivitySkeleton,
  Alert,
  AlertDescription,
  AlertTitle,
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  MetricChart,
  PageHeader,
  StatCard,
  StatCardGrid,
} from '@ac/ui';
import {
  AlertCircle,
  ArrowRight,
  CreditCard,
  FileText,
  Loader2,
  Package,
  Play,
  RefreshCw,
  Settings,
  TrendingUp,
  Zap,
} from 'lucide-react';

import { useDashboardStats } from '@/features/console/hooks/use-stats';
import { useAuthStore } from '@/stores';

// ============================================================================
// Utility Functions
// ============================================================================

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

function formatDuration(ms: number | undefined): string {
  if (!ms) return '-';
  if (ms < 1000) return `${ms}ms`;
  if (ms < 60000) return `${(ms / 1000).toFixed(1)}s`;
  return `${Math.floor(ms / 60000)}m ${Math.floor((ms % 60000) / 1000)}s`;
}

function runStatusToActivityStatus(status: RunStatus): 'success' | 'error' | 'pending' | 'running' | 'neutral' {
  switch (status) {
    case 'succeeded': return 'success';
    case 'failed': return 'error';
    case 'pending': return 'pending';
    case 'running': return 'running';
    case 'cancelled': return 'neutral';
    default: return 'neutral';
  }
}

// ============================================================================
// Quick Action Card
// ============================================================================

interface QuickActionProps {
  icon: React.ReactNode;
  title: string;
  description: string;
  href: string;
}

function QuickAction({ icon, title, description, href }: QuickActionProps) {
  return (
    <Link href={href} className="block group">
      <div className="flex items-center gap-3 p-3 rounded-lg border border-transparent transition-all duration-200 hover:bg-muted/50 hover:border-border">
        <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary group-hover:bg-primary group-hover:text-primary-foreground transition-colors duration-200">
          {icon}
        </div>
        <div className="min-w-0 flex-1">
          <p className="text-sm font-medium leading-none truncate group-hover:text-primary transition-colors">
            {title}
          </p>
          <p className="text-xs text-muted-foreground mt-1 truncate">
            {description}
          </p>
        </div>
      </div>
    </Link>
  );
}

// ============================================================================
// Page Component
// ============================================================================

export default function ConsoleDashboardPage() {
  const { currentTenant } = useAuthStore();
  const { data, isLoading, error, refetch, isRefetching } = useDashboardStats();

  // Generate sample chart data from runsToday (simplified without daily array)
  // In production, you would fetch this from a dedicated endpoint
  const chartData = [
    { name: 'Mon', value: Math.round((data?.runsToday ?? 0) * 0.8) },
    { name: 'Tue', value: Math.round((data?.runsToday ?? 0) * 0.9) },
    { name: 'Wed', value: Math.round((data?.runsToday ?? 0) * 1.1) },
    { name: 'Thu', value: Math.round((data?.runsToday ?? 0) * 0.95) },
    { name: 'Fri', value: Math.round((data?.runsToday ?? 0) * 1.2) },
    { name: 'Sat', value: Math.round((data?.runsToday ?? 0) * 0.7) },
    { name: 'Sun', value: data?.runsToday ?? 0 },
  ];

  // Sparkline data derived from chart data
  const runSparkline = chartData.map(d => d.value);
  const rate = data?.successRate ?? 0;
  const successSparkline = data ? [
    Math.round(rate * 0.95),
    Math.round(rate * 0.98),
    Math.round(rate * 0.97),
    Math.round(rate * 1.0),
    Math.round(rate * 0.99),
    Math.round(rate * 1.01),
    rate,
  ] : [];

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
      <StatCardGrid columns={{ default: 1, sm: 2, lg: 4 }}>
        <StatCard
          title="Total Runs"
          value={isLoading ? '-' : (data?.totalRuns ?? 0).toLocaleString()}
          change={data?.runsTrend}
          changeLabel="vs yesterday"
          icon={<Play className="h-4 w-4" />}
          sparklineData={runSparkline}
          loading={isLoading}
        />
        <StatCard
          title="Active Helpers"
          value={isLoading ? '-' : (data?.activeHelpers ?? 0).toString()}
          icon={<Package className="h-4 w-4" />}
          description="Installed and active"
          loading={isLoading}
        />
        <StatCard
          title="Success Rate"
          value={isLoading ? '-' : `${data?.successRate ?? 0}%`}
          change={data?.successRateTrend}
          changeLabel="vs yesterday"
          icon={<TrendingUp className="h-4 w-4" />}
          sparklineData={successSparkline}
          loading={isLoading}
        />
        <StatCard
          title="Total Spend"
          value={isLoading ? '-' : formatPrice(data?.totalSpendMinor ?? 0, data?.currency ?? 'USD')}
          icon={<CreditCard className="h-4 w-4" />}
          description="This billing period"
          loading={isLoading}
        />
      </StatCardGrid>

      {/* Charts & Activity Row */}
      <div className="grid gap-6 lg:grid-cols-7">
        {/* Weekly Activity Chart */}
        <Card className="lg:col-span-4">
          <CardHeader>
            <CardTitle>Weekly Activity</CardTitle>
            <CardDescription>
              Helper runs over the past 7 days
            </CardDescription>
          </CardHeader>
          <CardContent>
            <MetricChart
              type="area"
              data={chartData}
              height={200}
              showXAxis
              showGrid
              showTooltip
              loading={isLoading}
              color="hsl(var(--primary))"
            />
          </CardContent>
        </Card>

        {/* Quick Actions */}
        <Card className="lg:col-span-3">
          <CardHeader>
            <CardTitle>Quick Actions</CardTitle>
            <CardDescription>Common tasks and shortcuts</CardDescription>
          </CardHeader>
          <CardContent className="space-y-1">
            <QuickAction
              icon={<Play className="h-4 w-4" />}
              title="Run a Helper"
              description="Execute an installed helper"
              href="/console/helpers"
            />
            <QuickAction
              icon={<Package className="h-4 w-4" />}
              title="Browse Marketplace"
              description="Discover new helpers"
              href="/marketplace"
            />
            <QuickAction
              icon={<FileText className="h-4 w-4" />}
              title="View Receipts"
              description="See execution history"
              href="/console/receipts"
            />
            <QuickAction
              icon={<Settings className="h-4 w-4" />}
              title="Settings"
              description="Manage workspace"
              href="/console/settings"
            />
          </CardContent>
        </Card>
      </div>

      {/* Recent Activity */}
      <Card>
        <CardHeader>
          <div className="flex items-center justify-between">
            <div>
              <CardTitle>Recent Activity</CardTitle>
              <CardDescription>
                Latest helper executions
              </CardDescription>
            </div>
            <Button variant="outline" size="sm" asChild>
              <Link href="/console/runs">View all</Link>
            </Button>
          </div>
        </CardHeader>
        <CardContent>
          {isLoading ? (
            <ActivitySkeleton count={4} shimmer />
          ) : !data?.recentRuns?.length ? (
            <div className="flex flex-col items-center justify-center py-8 text-center">
              <div className="flex h-12 w-12 items-center justify-center rounded-full bg-muted mb-3">
                <Zap className="h-6 w-6 text-muted-foreground" />
              </div>
              <p className="text-muted-foreground mb-4">No runs yet</p>
              <Button variant="outline" size="sm" asChild>
                <Link href="/console/helpers">Run your first helper</Link>
              </Button>
            </div>
          ) : (
            <ActivityFeed showConnectors>
              {data.recentRuns.map((run) => (
                <Link
                  key={run.runId}
                  href={`/console/runs/${run.runId}`}
                  className="block hover:bg-muted/30 -mx-2 px-2 rounded-lg transition-colors"
                >
                  <ActivityItem
                    title={run.helperName ?? 'Unknown Helper'}
                    description={`Duration: ${formatDuration(run.durationMs)}`}
                    timestamp={run.createdAt ? formatRelativeTime(run.createdAt) : '--'}
                    status={runStatusToActivityStatus(run.status as RunStatus)}
                    metadata={run.status}
                    animated={run.status === 'running'}
                  />
                </Link>
              ))}
            </ActivityFeed>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
