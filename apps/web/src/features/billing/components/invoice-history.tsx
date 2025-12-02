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
  Skeleton,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
  cn,
} from '@ac/ui';
import {
  AlertCircle,
  CheckCircle2,
  Clock,
  Download,
  ExternalLink,
  FileText,
  Receipt,
  XCircle,
} from 'lucide-react';

import { useInvoices, type Invoice } from '../hooks/use-billing-v2';
import { formatCredits } from '../utils';

// ============================================================================
// Types
// ============================================================================

interface InvoiceHistoryProps {
  className?: string;
  limit?: number;
}

// ============================================================================
// Status Badge
// ============================================================================

function InvoiceStatusBadge({ status }: { status: Invoice['status'] }) {
  const variants: Record<
    Invoice['status'],
    { variant: 'default' | 'secondary' | 'destructive' | 'outline'; icon: typeof CheckCircle2; label: string }
  > = {
    paid: { variant: 'default', icon: CheckCircle2, label: 'Paid' },
    open: { variant: 'secondary', icon: Clock, label: 'Open' },
    draft: { variant: 'outline', icon: FileText, label: 'Draft' },
    uncollectible: { variant: 'destructive', icon: XCircle, label: 'Uncollectible' },
    void: { variant: 'outline', icon: XCircle, label: 'Void' },
  };

  const config = variants[status];
  const Icon = config.icon;

  return (
    <Badge variant={config.variant} className="gap-1">
      <Icon className="h-3 w-3" />
      {config.label}
    </Badge>
  );
}

// ============================================================================
// Invoice Row
// ============================================================================

function InvoiceRow({ invoice }: { invoice: Invoice }) {
  const formattedDate = new Date(invoice.createdAt).toLocaleDateString('en-US', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  });

  const period = `${new Date(invoice.periodStart).toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
  })} - ${new Date(invoice.periodEnd).toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
  })}`;

  return (
    <TableRow className="group">
      <TableCell>
        <div className="flex flex-col">
          <span className="font-mono text-sm">
            {invoice.invoiceNumber ?? invoice.invoiceId.slice(0, 12)}
          </span>
          <span className="text-xs text-muted-foreground">{formattedDate}</span>
        </div>
      </TableCell>
      <TableCell>
        <span className="text-sm text-muted-foreground">{period}</span>
      </TableCell>
      <TableCell>
        <InvoiceStatusBadge status={invoice.status} />
      </TableCell>
      <TableCell className="text-right">
        <span className="font-mono font-medium">
          {formatCredits(invoice.totalMinor, invoice.currency)}
        </span>
      </TableCell>
      <TableCell>
        <div className="flex items-center justify-end gap-2 opacity-0 group-hover:opacity-100 transition-opacity">
          {invoice.hostedInvoiceUrl && (
            <Button variant="ghost" size="sm" asChild>
              <a
                href={invoice.hostedInvoiceUrl}
                target="_blank"
                rel="noopener noreferrer"
                title="View invoice"
              >
                <ExternalLink className="h-4 w-4" />
              </a>
            </Button>
          )}
          {invoice.invoicePdfUrl && (
            <Button variant="ghost" size="sm" asChild>
              <a
                href={invoice.invoicePdfUrl}
                target="_blank"
                rel="noopener noreferrer"
                title="Download PDF"
              >
                <Download className="h-4 w-4" />
              </a>
            </Button>
          )}
        </div>
      </TableCell>
    </TableRow>
  );
}

// ============================================================================
// Skeleton Loader
// ============================================================================

function InvoiceHistorySkeleton() {
  return (
    <div className="space-y-3">
      {Array.from({ length: 5 }).map((_, i) => (
        <div key={i} className="flex items-center gap-4 p-3">
          <Skeleton className="h-10 w-24" />
          <Skeleton className="h-4 w-32" />
          <Skeleton className="h-6 w-16" />
          <Skeleton className="h-4 w-20 ml-auto" />
        </div>
      ))}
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
        <Receipt className="h-6 w-6 text-muted-foreground" />
      </div>
      <h3 className="text-lg font-medium">No invoices yet</h3>
      <p className="text-sm text-muted-foreground mt-1 max-w-sm">
        Once you add credits or subscribe to a plan, your invoices will appear here.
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
      <h3 className="text-lg font-medium">Failed to load invoices</h3>
      <p className="text-sm text-muted-foreground mt-1 mb-4">
        There was an error loading your invoice history.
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

export function InvoiceHistory({ className, limit = 25 }: InvoiceHistoryProps) {
  const { data, isLoading, error, refetch } = useInvoices({ limit });

  return (
    <Card className={cn(className)}>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <Receipt className="h-5 w-5" />
          Invoice History
        </CardTitle>
        <CardDescription>
          View and download your past invoices.
        </CardDescription>
      </CardHeader>
      <CardContent>
        {isLoading && <InvoiceHistorySkeleton />}

        {error && <ErrorState onRetry={() => refetch()} />}

        {!isLoading && !error && data?.invoices.length === 0 && <EmptyState />}

        {!isLoading && !error && data && data.invoices.length > 0 && (
          <div className="rounded-md border">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Invoice</TableHead>
                  <TableHead>Period</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead className="text-right">Amount</TableHead>
                  <TableHead className="w-[100px]" />
                </TableRow>
              </TableHeader>
              <TableBody>
                {data.invoices.map((invoice) => (
                  <InvoiceRow key={invoice.invoiceId} invoice={invoice} />
                ))}
              </TableBody>
            </Table>
          </div>
        )}

        {data?.hasMore && (
          <div className="mt-4 text-center">
            <Button variant="ghost" size="sm">
              Load more
            </Button>
          </div>
        )}
      </CardContent>
    </Card>
  );
}

export default InvoiceHistory;

