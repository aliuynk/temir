'use client';

import { useState } from 'react';
import { useAuth } from '@clerk/nextjs';
import Link from 'next/link';
import {
  Badge,
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  PageHeader,
  DataTable,
  type ColumnDef,
} from '@ac/ui';
import { useAuthStore } from '@/stores';
import { useReceipts } from '@/features/console/hooks/use-receipts';
import { useTenantBalance } from '@/features/console/hooks/use-billing';
import {
  ArrowUpRight,
  Download,
  FileText,
  CheckCircle2,
  XCircle,
  Calendar,
  Filter,
  Loader2,
} from 'lucide-react';
import type { ReceiptListItem } from '@/features/console/hooks/use-receipts';

const ITEMS_PER_PAGE = 20;

// ============================================================================
// Column Definitions
// ============================================================================

const columns: ColumnDef<ReceiptListItem>[] = [
  {
    accessorKey: 'receiptId',
    header: 'Receipt',
    cell: ({ row }) => (
      <Link
        href={`/console/receipts/${row.original.receiptId}`}
        className="font-mono text-sm text-primary hover:underline"
      >
        {row.original.receiptId.slice(0, 8)}...
      </Link>
    ),
  },
  {
    accessorKey: 'helperName',
    header: 'Helper',
    cell: ({ row }) => (
      <div className="flex flex-col gap-0.5">
        <span className="font-medium">{row.original.helperName || row.original.helperId}</span>
        <span className="text-xs text-muted-foreground">v{row.original.helperVersion}</span>
      </div>
    ),
  },
  {
    accessorKey: 'surface',
    header: 'Surface',
    cell: ({ row }) => (
      <Badge variant="secondary" className="font-mono text-xs">
        {row.original.surface}
      </Badge>
    ),
  },
  {
    accessorKey: 'priceMinor',
    header: 'Amount',
    cell: ({ row }) => (
      <span className="font-mono text-sm">
        {row.original.currency} {(row.original.priceMinor / 100).toFixed(2)}
      </span>
    ),
  },
  {
    accessorKey: 'verified',
    header: 'Signed',
    cell: ({ row }) =>
      row.original.verified ? (
        <div className="flex items-center gap-1 text-success">
          <CheckCircle2 className="h-4 w-4" />
          <span className="text-xs">Verified</span>
        </div>
      ) : (
        <div className="flex items-center gap-1 text-muted-foreground">
          <XCircle className="h-4 w-4" />
          <span className="text-xs">Unsigned</span>
        </div>
      ),
  },
  {
    accessorKey: 'createdAt',
    header: 'Created',
    cell: ({ row }) => {
      const createdAt = row.original.createdAt;
      if (!createdAt) return <span className="text-muted-foreground">--</span>;
      const date = new Date(createdAt);
      return (
        <div className="flex flex-col gap-0.5 text-sm">
          <span>{date.toLocaleDateString()}</span>
          <span className="text-xs text-muted-foreground">{date.toLocaleTimeString()}</span>
        </div>
      );
    },
  },
  {
    id: 'actions',
    header: '',
    cell: ({ row }) => (
      <div className="flex items-center justify-end gap-2">
        <Link href={`/console/receipts/${row.original.receiptId}`}>
          <Button variant="ghost" size="icon" className="h-8 w-8">
            <ArrowUpRight className="h-4 w-4" />
          </Button>
        </Link>
        {row.original.pdfUrl && (
          <a href={row.original.pdfUrl} target="_blank" rel="noopener noreferrer">
            <Button variant="ghost" size="icon" className="h-8 w-8">
              <Download className="h-4 w-4" />
            </Button>
          </a>
        )}
      </div>
    ),
  },
];

// ============================================================================
// Page Component
// ============================================================================

export default function ConsoleReceiptsPage() {
  const { isSignedIn } = useAuth();
  const { currentTenant } = useAuthStore();

  const [pagination, setPagination] = useState({ offset: 0, limit: ITEMS_PER_PAGE });
  const [dateRange, setDateRange] = useState<{ start?: string; end?: string }>({});

  // Fetch receipts
  const {
    data: receiptsData,
    isLoading: isLoadingReceipts,
    error: receiptsError,
  } = useReceipts({
    ...pagination,
    startDate: dateRange.start,
    endDate: dateRange.end,
  });

  // Fetch balance for the summary card
  const { data: balanceData } = useTenantBalance();

  // Calculate stats from receipts
  const receipts = receiptsData?.receipts ?? [];
  const total = receiptsData?.total ?? 0;
  const totalPages = Math.ceil(total / pagination.limit);
  const currentPage = Math.floor(pagination.offset / pagination.limit) + 1;

  // Sum up the amounts
  const totalAmount = receipts.reduce((acc, r) => acc + r.priceMinor, 0);
  const verifiedCount = receipts.filter((r) => r.verified).length;

  if (!isSignedIn || !currentTenant) {
    return (
      <div className="flex flex-col items-center justify-center h-96 text-center">
        <FileText className="h-16 w-16 text-muted-foreground/50 mb-4" />
        <h2 className="text-2xl font-bold tracking-tight">Welcome to Agent Commons</h2>
        <p className="text-muted-foreground mt-2">
          Please sign in and select a workspace to view your receipts.
        </p>
        <Button asChild className="mt-6">
          <Link href="/sign-in">Sign In</Link>
        </Button>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Receipts"
        description="Cryptographically signed records of all your helper executions."
        actions={
          <div className="flex items-center gap-2">
            <Button variant="outline" size="sm" disabled>
              <Filter className="mr-2 h-4 w-4" />
              Filter
            </Button>
            <Button variant="outline" size="sm" disabled>
              <Calendar className="mr-2 h-4 w-4" />
              Date Range
            </Button>
          </div>
        }
      />

      {/* Summary Cards */}
      <div className="grid gap-4 md:grid-cols-4">
        <Card>
          <CardHeader className="pb-2">
            <CardDescription>Total Receipts</CardDescription>
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">{total.toLocaleString()}</div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-2">
            <CardDescription>This Page Total</CardDescription>
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold font-mono">
              USD {(totalAmount / 100).toFixed(2)}
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-2">
            <CardDescription>Verified Signatures</CardDescription>
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">
              {verifiedCount}/{receipts.length}
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-2">
            <CardDescription>Current Balance</CardDescription>
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold font-mono">
              {balanceData && balanceData.balanceMinor !== undefined
                ? `${balanceData.currency ?? 'USD'} ${((balanceData.balanceMinor ?? 0) / 100).toFixed(2)}`
                : '--'}
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Receipts Table */}
      <Card>
        <CardHeader>
          <CardTitle>All Receipts</CardTitle>
          <CardDescription>
            Click on a receipt to view full details and verify the signature.
          </CardDescription>
        </CardHeader>
        <CardContent>
          {receiptsError ? (
            <div className="flex flex-col items-center justify-center py-12 text-center">
              <XCircle className="h-12 w-12 text-destructive mb-4" />
              <h3 className="text-lg font-semibold">Failed to load receipts</h3>
              <p className="text-muted-foreground mt-1">{receiptsError.message}</p>
              <Button
                variant="outline"
                className="mt-4"
                onClick={() => window.location.reload()}
              >
                Retry
              </Button>
            </div>
          ) : (
            <>
              <DataTable
                columns={columns}
                data={receipts}
                isLoading={isLoadingReceipts}
                searchKey="helperName"
                searchPlaceholder="Search by helper name..."
              />

              {/* Pagination */}
              {total > ITEMS_PER_PAGE && (
                <div className="flex items-center justify-between mt-4 pt-4 border-t">
                  <p className="text-sm text-muted-foreground">
                    Showing {pagination.offset + 1} to{' '}
                    {Math.min(pagination.offset + pagination.limit, total)} of {total} receipts
                  </p>
                  <div className="flex items-center gap-2">
                    <Button
                      variant="outline"
                      size="sm"
                      disabled={currentPage <= 1}
                      onClick={() =>
                        setPagination((p) => ({
                          ...p,
                          offset: Math.max(0, p.offset - p.limit),
                        }))
                      }
                    >
                      Previous
                    </Button>
                    <span className="text-sm text-muted-foreground">
                      Page {currentPage} of {totalPages}
                    </span>
                    <Button
                      variant="outline"
                      size="sm"
                      disabled={currentPage >= totalPages}
                      onClick={() =>
                        setPagination((p) => ({
                          ...p,
                          offset: p.offset + p.limit,
                        }))
                      }
                    >
                      Next
                    </Button>
                  </div>
                </div>
              )}
            </>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
