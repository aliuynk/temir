import { Badge, Button, Card, CardContent, CardHeader, CardTitle } from '@ac/ui';
import Link from 'next/link';
import { AlertCircle, FileText } from 'lucide-react';
import type { CreateRunResponse, GetRunResponse, ReceiptSummary } from '../../api';

interface RunStatusProps {
  run: CreateRunResponse | GetRunResponse['run'];
  receipt?: ReceiptSummary | null;
  error?: string | null;
}

export function RunStatus({ run, receipt, error }: RunStatusProps) {
  const isError = run.status === 'failed' || !!error;

  return (
    <Card className={isError ? "border-destructive/50" : ""}>
      <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
        <CardTitle className="text-base font-medium">Run Details</CardTitle>
        <Badge variant={isError ? "destructive" : run.status === 'succeeded' ? "default" : "secondary"} className="capitalize">
          {run.status}
        </Badge>
      </CardHeader>
      <CardContent>
        <dl className="grid grid-cols-2 gap-4 text-sm">
          <div>
            <dt className="text-muted-foreground">Run ID</dt>
            <dd className="font-mono text-xs truncate" title={run.runId}>{run.runId}</dd>
          </div>
          <div>
            <dt className="text-muted-foreground">Created</dt>
            <dd className="text-xs">{new Date(run.createdAt).toLocaleTimeString()}</dd>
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
              <Button asChild variant="outline" size="xs">
                <Link href={`/console/runs/${run.runId}`}>
                  View full details
                </Link>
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
