'use client';

import {
  Button,
  DataTable,
  DataTableColumnHeader,
  PageHeader,
  RunStatusBadge,
  type ColumnDef,
  type RunStatus,
} from '@ac/ui';
import { Eye, RefreshCw } from 'lucide-react';
import Link from 'next/link';
import { useMemo } from 'react';

// Types
interface Run {
  id: string;
  helperId: string;
  helperName: string;
  status: RunStatus;
  priceMinor: number;
  currency: string;
  duration: number | null;
  createdAt: string;
  completedAt: string | null;
}

// Mock data - replace with real API call
const mockRuns: Run[] = [
  {
    id: 'run_01HF123ABC',
    helperId: 'hlp_invoice',
    helperName: 'Invoice Helper',
    status: 'succeeded',
    priceMinor: 25,
    currency: 'USD',
    duration: 3200,
    createdAt: '2024-11-27T10:30:00Z',
    completedAt: '2024-11-27T10:30:03Z',
  },
  {
    id: 'run_01HF456DEF',
    helperId: 'hlp_pdf',
    helperName: 'PDF Reader',
    status: 'running',
    priceMinor: 15,
    currency: 'USD',
    duration: null,
    createdAt: '2024-11-27T10:28:00Z',
    completedAt: null,
  },
  {
    id: 'run_01HF789GHI',
    helperId: 'hlp_email',
    helperName: 'Email Summarizer',
    status: 'failed',
    priceMinor: 10,
    currency: 'USD',
    duration: 500,
    createdAt: '2024-11-27T10:25:00Z',
    completedAt: '2024-11-27T10:25:00Z',
  },
  {
    id: 'run_01HF012JKL',
    helperId: 'hlp_invoice',
    helperName: 'Invoice Helper',
    status: 'succeeded',
    priceMinor: 25,
    currency: 'USD',
    duration: 2900,
    createdAt: '2024-11-27T08:15:00Z',
    completedAt: '2024-11-27T08:15:02Z',
  },
  {
    id: 'run_01HF345MNO',
    helperId: 'hlp_xero',
    helperName: 'Xero Connector',
    status: 'cancelled',
    priceMinor: 50,
    currency: 'USD',
    duration: 1200,
    createdAt: '2024-11-27T07:00:00Z',
    completedAt: '2024-11-27T07:00:01Z',
  },
  {
    id: 'run_01HF678PQR',
    helperId: 'hlp_invoice',
    helperName: 'Invoice Helper',
    status: 'refunded',
    priceMinor: 25,
    currency: 'USD',
    duration: 4500,
    createdAt: '2024-11-26T16:30:00Z',
    completedAt: '2024-11-26T16:30:04Z',
  },
];

// Column definitions
const columns: ColumnDef<Run, unknown>[] = [
  {
    accessorKey: 'id',
    header: ({ column }) => (
      <DataTableColumnHeader column={column} title="Run ID" />
    ),
    cell: ({ row }) => (
      <span className="font-mono text-xs">{row.getValue('id')}</span>
    ),
  },
  {
    accessorKey: 'helperName',
    header: ({ column }) => (
      <DataTableColumnHeader column={column} title="Helper" />
    ),
    cell: ({ row }) => (
      <div className="flex flex-col">
        <span className="font-medium">{row.getValue('helperName')}</span>
        <span className="text-xs text-muted-foreground">{row.original.helperId}</span>
      </div>
    ),
  },
  {
    accessorKey: 'status',
    header: ({ column }) => (
      <DataTableColumnHeader column={column} title="Status" />
    ),
    cell: ({ row }) => <RunStatusBadge status={row.getValue('status')} />,
    filterFn: (row, id, value) => {
      return value.includes(row.getValue(id));
    },
  },
  {
    accessorKey: 'priceMinor',
    header: ({ column }) => (
      <DataTableColumnHeader column={column} title="Price" />
    ),
    cell: ({ row }) => {
      const amount = row.getValue('priceMinor') as number;
      const currency = row.original.currency;
      const formatted = new Intl.NumberFormat('en-US', {
        style: 'currency',
        currency,
        minimumFractionDigits: 2,
      }).format(amount / 100);
      return <span className="font-medium">{formatted}</span>;
    },
  },
  {
    accessorKey: 'duration',
    header: ({ column }) => (
      <DataTableColumnHeader column={column} title="Duration" />
    ),
    cell: ({ row }) => {
      const duration = row.getValue('duration') as number | null;
      if (duration === null) {
        return <span className="text-muted-foreground">—</span>;
      }
      const seconds = (duration / 1000).toFixed(1);
      return <span>{seconds}s</span>;
    },
  },
  {
    accessorKey: 'createdAt',
    header: ({ column }) => (
      <DataTableColumnHeader column={column} title="Created" />
    ),
    cell: ({ row }) => {
      const date = new Date(row.getValue('createdAt'));
      return (
        <div className="flex flex-col">
          <span>{date.toLocaleDateString()}</span>
          <span className="text-xs text-muted-foreground">
            {date.toLocaleTimeString()}
          </span>
        </div>
      );
    },
  },
  {
    id: 'actions',
    cell: ({ row }) => (
      <Button variant="ghost" size="icon" asChild>
        <Link href={`/console/runs/${row.original.id}`}>
          <Eye className="h-4 w-4" />
          <span className="sr-only">View run</span>
        </Link>
      </Button>
    ),
  },
];

export default function RunsPage() {
  // In a real app, this would use SWR or React Query
  const runs = useMemo(() => mockRuns, []);

  return (
    <div className="space-y-6">
      <PageHeader
        title="Runs"
        description="View and manage all helper executions"
        actions={
          <Button variant="outline" size="sm">
            <RefreshCw className="mr-2 h-4 w-4" />
            Refresh
          </Button>
        }
      />

      <DataTable
        columns={columns}
        data={runs}
        searchKey="helperName"
        searchPlaceholder="Search helpers..."
        showPagination
        pageSize={10}
        emptyMessage="No runs found. Start by running a helper."
      />
    </div>
  );
}

