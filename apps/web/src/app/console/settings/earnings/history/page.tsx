'use client';

import { useState } from 'react';
import { useAuth } from '@clerk/nextjs';
import Link from 'next/link';
import {
  Badge,
  Button,
  Card,
  CardContent,
  DataTable,
  PageHeader,
  Skeleton,
} from '@ac/ui';
import { useAuthStore } from '@/stores';
import { useTransfers } from '@/features/console/hooks/use-builder';
import { formatEarnings } from '@ac/api-client';
import type { ColumnDef } from '@tanstack/react-table';
import {
  ArrowLeft,
  DollarSign,
  ExternalLink,
} from 'lucide-react';

// ============================================================================
// Utils
// ============================================================================

function formatDate(dateString: string): { date: string; time: string } {
  const date = new Date(dateString);
  return {
    date: date.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }),
    time: date.toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' }),
  };
}

// ============================================================================
// Types
// ============================================================================

interface Transfer {
  transferId: string;
  amountMinor: number;
  currency: string;
  status: string;
  runId: string | null;
  description: string | null;
  createdAt: string;
}

// ============================================================================
// Table Columns
// ============================================================================

const columns: ColumnDef<Transfer>[] = [
  {
    accessorKey: 'createdAt',
    header: 'Date',
    cell: ({ row }) => {
      const { date, time } = formatDate(row.original.createdAt);
      return (
        <div>
          <span className="font-medium">{date}</span>
          <span className="block text-xs text-muted-foreground">{time}</span>
        </div>
      );
    },
  },
  {
    accessorKey: 'description',
    header: 'Description',
    cell: ({ row }) => (
      <span className="text-sm">
        {row.original.description || 'Payout'}
      </span>
    ),
  },
  {
    accessorKey: 'runId',
    header: 'Run',
    cell: ({ row }) => {
      if (!row.original.runId) {
        return <span className="text-muted-foreground">—</span>;
      }
      return (
        <Link
          href={`/console/runs/${row.original.runId}`}
          className="text-primary hover:underline flex items-center gap-1"
        >
          {row.original.runId.slice(0, 8)}
          <ExternalLink className="h-3 w-3" />
        </Link>
      );
    },
  },
  {
    accessorKey: 'status',
    header: 'Status',
    cell: ({ row }) => {
      const status = row.original.status;
      const variant = status === 'paid' ? 'success' : 'secondary';
      return (
        <Badge variant={variant === 'success' ? 'default' : 'secondary'} className={variant === 'success' ? 'bg-success text-success-foreground' : ''}>
          {status}
        </Badge>
      );
    },
  },
  {
    accessorKey: 'amountMinor',
    header: () => <div className="text-right">Amount</div>,
    cell: ({ row }) => (
      <div className="text-right font-mono font-medium text-success">
        +{formatEarnings(row.original.amountMinor, row.original.currency)}
      </div>
    ),
  },
];

// ============================================================================
// Page Component
// ============================================================================

export default function TransferHistoryPage() {
  const { isSignedIn } = useAuth();
  const { currentTenant } = useAuthStore();

  const [page, setPage] = useState(0);
  const limit = 20;

  const {
    data,
    isLoading,
    error,
    refetch,
  } = useTransfers({ limit, offset: page * limit });

  if (!isSignedIn || !currentTenant) {
    return (
      <div className="flex flex-col items-center justify-center h-96 text-center">
        <DollarSign className="h-16 w-16 text-muted-foreground/50 mb-4" />
        <h2 className="text-2xl font-bold tracking-tight">Welcome to Agent Commons</h2>
        <p className="text-muted-foreground mt-2">
          Please sign in and select a workspace to view transfer history.
        </p>
        <Button asChild className="mt-6">
          <Link href="/sign-in">Sign In</Link>
        </Button>
      </div>
    );
  }

  if (error) {
    return (
      <Card className="border-destructive/50">
        <CardContent className="flex flex-col items-center justify-center py-12 text-center">
          <p className="text-lg font-medium">Failed to load transfers</p>
          <p className="text-muted-foreground mt-1">{error.message}</p>
          <Button variant="outline" className="mt-4" onClick={() => refetch()}>
            Retry
          </Button>
        </CardContent>
      </Card>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex items-center gap-4">
        <Button variant="ghost" size="icon" asChild>
          <Link href="/console/settings/earnings">
            <ArrowLeft className="h-4 w-4" />
          </Link>
        </Button>
        <PageHeader
          title="Transfer History"
          description="View all payouts to your connected account."
        />
      </div>

      <Card>
        <CardContent className="p-0">
          {isLoading ? (
            <div className="p-6 space-y-4">
              {[...Array(5)].map((_, i) => (
                <div key={i} className="flex items-center justify-between">
                  <div className="space-y-2">
                    <Skeleton className="h-4 w-24" />
                    <Skeleton className="h-3 w-32" />
                  </div>
                  <Skeleton className="h-6 w-20" />
                </div>
              ))}
            </div>
          ) : data && data.transfers.length > 0 ? (
            <DataTable
              columns={columns}
              data={data.transfers}
              pageSize={limit}
              showPagination
            />
          ) : (
            <div className="flex flex-col items-center justify-center py-16 text-center">
              <DollarSign className="h-12 w-12 text-muted-foreground/50 mb-4" />
              <p className="text-lg font-medium">No transfers yet</p>
              <p className="text-muted-foreground mt-1">
                Payouts will appear here when your helpers are used.
              </p>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}

