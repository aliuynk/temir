'use client';

import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
  Badge,
} from '@ac/ui';
import { History, Loader2 } from 'lucide-react';
import { formatMinorCurrency, formatDuration, getProfileDisplayName } from '@ac/api-client';

import { useHostingUsage } from '../hooks/use-hosting-credits';

interface HostingUsageTableProps {
  limit?: number;
}

function formatRelativeTime(timestamp: string): string {
  const date = new Date(timestamp);
  const diffSeconds = Math.round((date.getTime() - Date.now()) / 1000);

  const rtf = new Intl.RelativeTimeFormat('en', { numeric: 'auto' });
  const absSeconds = Math.abs(diffSeconds);

  if (absSeconds < 60) return rtf.format(diffSeconds, 'second');
  const diffMinutes = Math.round(diffSeconds / 60);
  if (Math.abs(diffMinutes) < 60) return rtf.format(diffMinutes, 'minute');
  const diffHours = Math.round(diffSeconds / 3600);
  if (Math.abs(diffHours) < 24) return rtf.format(diffHours, 'hour');
  const diffDays = Math.round(diffSeconds / 86400);
  if (Math.abs(diffDays) < 30) return rtf.format(diffDays, 'day');
  const diffMonths = Math.round(diffSeconds / 2_592_000);
  if (Math.abs(diffMonths) < 12) return rtf.format(diffMonths, 'month');
  const diffYears = Math.round(diffSeconds / 31_536_000);
  return rtf.format(diffYears, 'year');
}

export function HostingUsageTable({ limit = 20 }: HostingUsageTableProps) {
  const { data, isLoading, error } = useHostingUsage(limit);

  if (isLoading) {
    return (
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <History className="h-5 w-5" />
            Usage History
          </CardTitle>
        </CardHeader>
        <CardContent className="flex items-center justify-center py-8">
          <Loader2 className="h-8 w-8 animate-spin text-muted-foreground" />
        </CardContent>
      </Card>
    );
  }

  if (error) {
    return (
      <Card className="border-destructive">
        <CardHeader>
          <CardTitle>Error Loading Usage</CardTitle>
        </CardHeader>
        <CardContent>
          <p className="text-sm text-muted-foreground">
            Failed to load usage history. Please try again.
          </p>
        </CardContent>
      </Card>
    );
  }

  const entries = data?.entries ?? [];

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <History className="h-5 w-5" />
          Usage History
        </CardTitle>
        <CardDescription>
          Recent hosting credit usage for L2/L3 helper executions
        </CardDescription>
      </CardHeader>
      <CardContent>
        {entries.length === 0 ? (
          <div className="text-center py-8 text-muted-foreground">
            <p>No usage history yet.</p>
            <p className="text-sm mt-1">
              Usage will appear here when you run L2/L3 helpers.
            </p>
          </div>
        ) : (
          <>
            {/* Summary */}
            <div className="mb-4 p-3 rounded-lg bg-muted">
              <div className="flex items-center justify-between">
                <span className="text-sm text-muted-foreground">Total Spend</span>
                <span className="font-bold">
                  {formatMinorCurrency(data?.totalSpendMinor ?? 0, data?.currency ?? 'USD')}
                </span>
              </div>
            </div>

            {/* Table */}
            <div className="rounded-md border">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Time</TableHead>
                    <TableHead>Helper</TableHead>
                    <TableHead>Profile</TableHead>
                    <TableHead>Duration</TableHead>
                    <TableHead className="text-right">Cost</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {entries.map((entry, index) => (
                    <TableRow key={`${entry.runId}-${index}`}>
                      <TableCell className="text-muted-foreground">
                        {formatRelativeTime(entry.timestamp)}
                      </TableCell>
                      <TableCell>
                        <code className="text-xs bg-muted px-1.5 py-0.5 rounded">
                          {entry.helperId ?? 'Unknown'}
                        </code>
                      </TableCell>
                      <TableCell>
                        <Badge variant="outline">
                          {getProfileDisplayName(entry.profile)}
                        </Badge>
                      </TableCell>
                      <TableCell>{formatDuration(entry.durationMs)}</TableCell>
                      <TableCell className="text-right font-medium">
                        {formatMinorCurrency(entry.costMinor, entry.currency)}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          </>
        )}
      </CardContent>
    </Card>
  );
}

