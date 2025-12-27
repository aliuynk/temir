import { Badge, Button, Card, CardContent, CardHeader, CardTitle } from '@temir/ui';
import { motion } from 'framer-motion';
import { AlertCircle, FileText } from 'lucide-react';
import Link from 'next/link';

import type { CreateRunResponse, ReceiptSummary } from '../../api';

interface RunStatusProps {
  run: CreateRunResponse;
  receipt?: ReceiptSummary | null;
  error?: string | null;
}

export function RunStatus({ run, receipt, error }: RunStatusProps) {
  const isError = run.status === 'failed' || !!error;

  return (
    <Card className={isError ? 'border-destructive/50' : ''}>
      <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
        <CardTitle className="text-base font-medium">Run Details</CardTitle>
        <Badge
          variant={isError ? 'destructive' : run.status === 'succeeded' ? 'default' : 'secondary'}
          className="capitalize gap-1.5 pl-1.5"
        >
          {(run.status === 'running' || run.status === 'pending') && (
            <span className="relative flex h-2 w-2">
              <motion.span
                animate={{ scale: [1, 1.5], opacity: [0.5, 0] }}
                transition={{ duration: 1, repeat: Infinity }}
                className="absolute inline-flex h-full w-full rounded-full bg-current opacity-75"
              />
              <span className="relative inline-flex rounded-full h-2 w-2 bg-current"></span>
            </span>
          )}
          {run.status}
        </Badge>
      </CardHeader>
      <CardContent>
        <dl className="grid grid-cols-2 gap-4 text-sm">
          <div>
            <dt className="text-muted-foreground">Run ID</dt>
            <dd className="font-mono text-xs truncate" title={run.runId}>
              {run.runId}
            </dd>
          </div>
          <div>
            <dt className="text-muted-foreground">Created</dt>
            <dd className="text-xs">
              {run.createdAt ? new Date(run.createdAt).toLocaleTimeString() : '-'}
            </dd>
          </div>
        </dl>

        {isError && (
          <div className="mt-4 rounded-md bg-destructive/10 p-3 text-sm text-destructive">
            <div className="flex items-center gap-2 font-semibold">
              <AlertCircle className="h-4 w-4" />
              Error
            </div>
            <p className="mt-1">{error ?? 'Unknown error occurred'}</p>
          </div>
        )}

        {receipt && (
          <div className="mt-4 rounded-md border bg-muted/50 p-3">
            <div className="flex items-center justify-between gap-2 mb-2">
              <div className="flex items-center gap-2">
                <FileText className="h-4 w-4 text-muted-foreground" />
                <span className="text-sm font-medium">Receipt Generated</span>
              </div>
              <Button asChild variant="outline" size="sm">
                <Link href={`/console/runs/${run.runId}`}>View full details</Link>
              </Button>
            </div>
            <pre className="max-h-[100px] overflow-auto rounded bg-background p-2 text-[10px] text-muted-foreground font-mono border">
              {JSON.stringify(receipt.json, null, 2)}
            </pre>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
