'use client';

import { useRouter } from 'next/navigation';
import { useState } from 'react';

import type { RunStatus, RunSummary } from '@ac/api-client';
import {
  Alert,
  AlertDescription,
  AlertTitle,
  Badge,
  Button,
  DataTable,
  DataTableColumnHeader,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
  PageHeader,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  Skeleton,
  type ColumnDef
} from '@ac/ui';
import {
  AlertCircle,
  CheckCircle2,
  Clock,
  Copy,
  Download,
  ExternalLink,
  Loader2,
  MoreHorizontal,
  Play,
  RefreshCw,
  XCircle,
} from 'lucide-react';
import { toast } from 'sonner';

import { useRuns } from '@/features/console/hooks/use-runs';
import { useAuthStore } from '@/stores';

// ============================================================================
// Column Definitions
// ============================================================================

const statusConfig: Record<RunStatus, { icon: React.ReactNode; variant: 'default' | 'secondary' | 'destructive' | 'outline'; label: string }> = {
  pending: {
    icon: <Clock className="h-3 w-3" />,
    variant: 'secondary',
    label: 'Pending',
  },
  running: {
    icon: <Loader2 className="h-3 w-3 animate-spin" />,
    variant: 'default',
    label: 'Running',
  },
  succeeded: {
    icon: <CheckCircle2 className="h-3 w-3" />,
    variant: 'outline',
    label: 'Succeeded',
  },
  failed: {
    icon: <XCircle className="h-3 w-3" />,
    variant: 'destructive',
    label: 'Failed',
  },
  cancelled: {
    icon: <AlertCircle className="h-3 w-3" />,
    variant: 'secondary',
    label: 'Cancelled',
  },
  refunded: {
    icon: <RefreshCw className="h-3 w-3" />,
    variant: 'secondary',
    label: 'Refunded',
  },
};

function StatusBadge({ status }: { status: RunStatus }) {
  const config = statusConfig[status] ?? statusConfig.pending;
  return (
    <Badge variant={config.variant} className="gap-1 font-medium">
      {config.icon}
      {config.label}
    </Badge>
  );
}

function formatDuration(ms: number | undefined): string {
  if (!ms) return '-';
  if (ms < 1000) return `${ms}ms`;
  if (ms < 60000) return `${(ms / 1000).toFixed(1)}s`;
  return `${Math.floor(ms / 60000)}m ${Math.floor((ms % 60000) / 1000)}s`;
}

function formatPrice(minor: number, currency: string): string {
  if (minor === 0) return 'Free';
  return new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency,
    minimumFractionDigits: 2,
  }).format(minor / 100);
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

  return date.toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  });
}

const columns: ColumnDef<RunSummary>[] = [
  {
    accessorKey: 'runId',
    header: 'Run ID',
    cell: ({ row }) => (
      <code className="text-xs font-mono text-muted-foreground">
        {row.original.runId.substring(0, 12)}...
      </code>
    ),
  },
  {
    accessorKey: 'helperName',
    header: ({ column }) => (
      <DataTableColumnHeader column={column} title="Helper" />
    ),
    cell: ({ row }) => (
      <div className="font-medium">
        {row.original.helperName ?? row.original.helperId}
      </div>
    ),
  },
  {
    accessorKey: 'status',
    header: ({ column }) => (
      <DataTableColumnHeader column={column} title="Status" />
    ),
    cell: ({ row }) => <StatusBadge status={row.original.status} />,
    filterFn: (row, id, value) => value.includes(row.getValue(id)),
  },
  {
    accessorKey: 'surface',
    header: 'Surface',
    cell: ({ row }) => (
      <Badge variant="outline" className="capitalize">
        {row.original.surface}
      </Badge>
    ),
  },
  {
    accessorKey: 'priceMinor',
    header: ({ column }) => (
      <DataTableColumnHeader column={column} title="Cost" />
    ),
    cell: ({ row }) => (
      <span className="tabular-nums">
        {formatPrice(row.original.priceMinor ?? 0, row.original.currency ?? 'USD')}
      </span>
    ),
  },
  {
    accessorKey: 'durationMs',
    header: ({ column }) => (
      <DataTableColumnHeader column={column} title="Duration" />
    ),
    cell: ({ row }) => (
      <span className="text-muted-foreground tabular-nums">
        {formatDuration(row.original.durationMs ?? 0)}
      </span>
    ),
  },
  {
    accessorKey: 'createdAt',
    header: ({ column }) => (
      <DataTableColumnHeader column={column} title="Created" />
    ),
    cell: ({ row }) => (
      <span className="text-muted-foreground">
        {row.original.createdAt ? formatRelativeTime(row.original.createdAt) : '--'}
      </span>
    ),
  },
  {
    id: 'actions',
    header: '',
    cell: ({ row }) => {
      const run = row.original;
      const handleCopyId = () => {
        navigator.clipboard.writeText(run.runId);
        toast.success('Run ID copied to clipboard');
      };
      return (
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button variant="ghost" className="h-8 w-8 p-0">
              <span className="sr-only">Open menu</span>
              <MoreHorizontal className="h-4 w-4" />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            <DropdownMenuItem asChild>
              <a href={`/console/runs/${run.runId}`}>
                <ExternalLink className="mr-2 h-4 w-4" />
                View Details
              </a>
            </DropdownMenuItem>
            <DropdownMenuItem onClick={handleCopyId}>
              <Copy className="mr-2 h-4 w-4" />
              Copy Run ID
            </DropdownMenuItem>
            {run.receiptId && (
              <DropdownMenuItem asChild>
                <a href={`/console/receipts/${run.receiptId}`}>
                  <Download className="mr-2 h-4 w-4" />
                  View Receipt
                </a>
              </DropdownMenuItem>
            )}
          </DropdownMenuContent>
        </DropdownMenu>
      );
    },
  },
];

// ============================================================================
// Page Component
// ============================================================================

export default function RunsPage() {
  const router = useRouter();
  const { currentTenant } = useAuthStore();

  // Filters
  const [statusFilter, setStatusFilter] = useState<RunStatus | 'all'>('all');
  const [surfaceFilter, setSurfaceFilter] = useState<string>('all');

  // Build query params
  const queryParams = {
    limit: 50,
    status: statusFilter !== 'all' ? statusFilter : undefined,
    surface: surfaceFilter !== 'all' ? surfaceFilter : undefined,
  };

  const { data, isLoading, error, refetch, isRefetching } = useRuns(queryParams, {
    refetchInterval: 30000, // Refresh every 30 seconds
  });

  const handleRowClick = (run: RunSummary) => {
    router.push(`/console/runs/${run.runId}`);
  };

  if (!currentTenant) {
    return (
      <div className="space-y-8">
        <PageHeader
          title="Runs"
          description="View and manage your helper executions."
        />
        <Alert>
          <AlertCircle className="h-4 w-4" />
          <AlertTitle>No workspace selected</AlertTitle>
          <AlertDescription>
            Please select a workspace to view runs.
          </AlertDescription>
        </Alert>
      </div>
    );
  }

  if (error) {
    return (
      <div className="space-y-8">
        <PageHeader
          title="Runs"
          description="View and manage your helper executions."
        />
        <Alert variant="destructive">
          <AlertCircle className="h-4 w-4" />
          <AlertTitle>Error loading runs</AlertTitle>
          <AlertDescription>
            {error.message}
            <Button
              variant="outline"
              size="sm"
              className="mt-2"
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
        title="Runs"
        description={`${data?.total ?? 0} total runs across all helpers`}
        actions={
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
        }
      />

      {/* Filters */}
      <div className="flex items-center gap-4">
        <div className="flex items-center gap-2">
          <span className="text-sm text-muted-foreground">Status:</span>
          <Select
            value={statusFilter}
            onValueChange={(value) => setStatusFilter(value as RunStatus | 'all')}
          >
            <SelectTrigger className="w-[140px]">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All</SelectItem>
              <SelectItem value="pending">Pending</SelectItem>
              <SelectItem value="running">Running</SelectItem>
              <SelectItem value="succeeded">Succeeded</SelectItem>
              <SelectItem value="failed">Failed</SelectItem>
              <SelectItem value="cancelled">Cancelled</SelectItem>
              <SelectItem value="refunded">Refunded</SelectItem>
            </SelectContent>
          </Select>
        </div>

        <div className="flex items-center gap-2">
          <span className="text-sm text-muted-foreground">Surface:</span>
          <Select
            value={surfaceFilter}
            onValueChange={setSurfaceFilter}
          >
            <SelectTrigger className="w-[140px]">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All</SelectItem>
              <SelectItem value="console">Console</SelectItem>
              <SelectItem value="slack">Slack</SelectItem>
              <SelectItem value="api">API</SelectItem>
              <SelectItem value="hosted">Hosted</SelectItem>
              <SelectItem value="embed">Embed</SelectItem>
            </SelectContent>
          </Select>
        </div>
      </div>

      {/* Table */}
      {isLoading ? (
        <div className="space-y-4">
          <div className="rounded-md border">
            <div className="p-4 space-y-4">
              {Array.from({ length: 5 }).map((_, i) => (
                <div key={i} className="flex items-center gap-4">
                  <Skeleton className="h-4 w-24" />
                  <Skeleton className="h-4 w-32" />
                  <Skeleton className="h-6 w-20" />
                  <Skeleton className="h-4 w-16" />
                  <Skeleton className="h-4 w-16" />
                  <Skeleton className="h-4 w-12" />
                  <Skeleton className="h-4 w-24" />
                </div>
              ))}
            </div>
          </div>
        </div>
      ) : data?.runs.length === 0 ? (
        <div className="flex flex-col items-center justify-center py-16 text-center border rounded-lg">
          <Play className="h-12 w-12 text-muted-foreground mb-4" />
          <h3 className="text-lg font-semibold mb-2">No runs yet</h3>
          <p className="text-muted-foreground max-w-md mb-6">
            {statusFilter !== 'all' || surfaceFilter !== 'all'
              ? 'No runs match your current filters. Try adjusting the filters or run a helper.'
              : 'Run a helper from the Helpers page to see your execution history here.'}
          </p>
          <Button onClick={() => router.push('/console/helpers')}>
            <Play className="mr-2 h-4 w-4" />
            Run a Helper
          </Button>
        </div>
      ) : (
        <DataTable
          columns={columns}
          data={data?.runs ?? []}
          searchKey="helperName"
          searchPlaceholder="Search by helper name..."
          showColumnToggle
          showPagination
          pageSize={20}
          onRowClick={handleRowClick}
          emptyMessage="No runs found."
        />
      )}

      {/* Pagination info */}
      {data && data.total > 0 && (
        <div className="flex items-center justify-between text-sm text-muted-foreground">
          <div>
            Showing {data.runs.length} of {data.total} runs
          </div>
          {data.hasMore && (
            <div className="text-muted-foreground">
              More runs available. Refine your filters to see specific runs.
            </div>
          )}
        </div>
      )}
    </div>
  );
}
