import { Button, Card, CardContent, CardDescription, CardHeader, CardTitle, PageHeader } from '@ac/ui';
import { ArrowRight, FileText, Package, Play, TrendingUp } from 'lucide-react';
import Link from 'next/link';

export const metadata = {
  title: 'Dashboard',
};

// Mock data - replace with real API calls
const stats = [
  {
    title: 'Total Runs',
    value: '1,234',
    change: '+12%',
    changeType: 'positive' as const,
    icon: Play,
  },
  {
    title: 'Active Helpers',
    value: '12',
    change: '+2',
    changeType: 'positive' as const,
    icon: Package,
  },
  {
    title: 'Receipts',
    value: '856',
    change: '+8%',
    changeType: 'positive' as const,
    icon: FileText,
  },
  {
    title: 'Success Rate',
    value: '98.5%',
    change: '+0.5%',
    changeType: 'positive' as const,
    icon: TrendingUp,
  },
];

const recentRuns = [
  {
    id: 'run_1',
    helper: 'Invoice Helper',
    status: 'succeeded',
    duration: '3.2s',
    timestamp: '2 minutes ago',
  },
  {
    id: 'run_2',
    helper: 'PDF Reader',
    status: 'succeeded',
    duration: '1.8s',
    timestamp: '15 minutes ago',
  },
  {
    id: 'run_3',
    helper: 'Email Summarizer',
    status: 'failed',
    duration: '0.5s',
    timestamp: '1 hour ago',
  },
  {
    id: 'run_4',
    helper: 'Invoice Helper',
    status: 'succeeded',
    duration: '2.9s',
    timestamp: '2 hours ago',
  },
];

export default function ConsoleDashboardPage() {
  return (
    <div className="space-y-8">
      <PageHeader
        title="Dashboard"
        description="Welcome back! Here's an overview of your activity."
        actions={
          <Button asChild>
            <Link href="/console/helpers">
              Run a Helper
              <ArrowRight className="ml-2 h-4 w-4" />
            </Link>
          </Button>
        }
      />

      {/* Stats Grid */}
      <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-4">
        {stats.map((stat) => (
          <Card key={stat.title}>
            <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
              <CardTitle className="text-sm font-medium">{stat.title}</CardTitle>
              <stat.icon className="h-4 w-4 text-muted-foreground" />
            </CardHeader>
            <CardContent>
              <div className="text-2xl font-bold">{stat.value}</div>
              <p className="text-xs text-muted-foreground">
                <span
                  className={
                    stat.changeType === 'positive'
                      ? 'text-success'
                      : 'text-destructive'
                  }
                >
                  {stat.change}
                </span>{' '}
                from last month
              </p>
            </CardContent>
          </Card>
        ))}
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
            <div className="space-y-4">
              {recentRuns.map((run) => (
                <div
                  key={run.id}
                  className="flex items-center justify-between border-b pb-4 last:border-0 last:pb-0"
                >
                  <div className="space-y-1">
                    <p className="text-sm font-medium leading-none">
                      {run.helper}
                    </p>
                    <p className="text-sm text-muted-foreground">
                      {run.timestamp}
                    </p>
                  </div>
                  <div className="flex items-center gap-4">
                    <span className="text-sm text-muted-foreground">
                      {run.duration}
                    </span>
                    <span
                      className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-medium ${
                        run.status === 'succeeded'
                          ? 'bg-success/10 text-success'
                          : 'bg-destructive/10 text-destructive'
                      }`}
                    >
                      {run.status}
                    </span>
                  </div>
                </div>
              ))}
            </div>
          </CardContent>
        </Card>

        {/* Quick Actions */}
        <Card className="lg:col-span-3">
          <CardHeader>
            <CardTitle>Quick Actions</CardTitle>
            <CardDescription>Common tasks and shortcuts</CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <Button variant="outline" className="w-full justify-start" asChild>
              <Link href="/console/helpers">
                <Play className="mr-2 h-4 w-4" />
                Run a Helper
              </Link>
            </Button>
            <Button variant="outline" className="w-full justify-start" asChild>
              <Link href="/console/receipts">
                <FileText className="mr-2 h-4 w-4" />
                View Receipts
              </Link>
            </Button>
            <Button variant="outline" className="w-full justify-start" asChild>
              <Link href="/console/integrations/slack">
                <Package className="mr-2 h-4 w-4" />
                Manage Integrations
              </Link>
            </Button>
            <Button variant="outline" className="w-full justify-start" asChild>
              <Link href="/console/settings/billing">
                <TrendingUp className="mr-2 h-4 w-4" />
                View Usage & Billing
              </Link>
            </Button>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
