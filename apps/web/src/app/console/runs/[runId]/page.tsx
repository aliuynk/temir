'use client';

import type { GetRunResponse } from '@/features/console/api';
import { getRun } from '@/features/console/api';
import { EventsTimeline } from '@/features/console/components/runner/events-timeline';
import { RunStatus } from '@/features/console/components/runner/run-status';
import { Button } from '@ac/ui';
import { useAuth } from '@clerk/nextjs';
import { ArrowLeft } from 'lucide-react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useEffect, useState } from 'react';

export default function RunDetailsPage() {
  const params = useParams<{ runId: string }>();
  const runId = params.runId;
  const { getToken } = useAuth();

  const [data, setData] = useState<GetRunResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;

    const fetchRun = async () => {
      setIsLoading(true);
      setError(null);
      try {
        const token = await getToken();
        const options = token ? { headers: { Authorization: `Bearer ${token}` } } : undefined;
        const response = await getRun(runId, options);
        if (!cancelled) {
          setData(response.data);
        }
      } catch (err) {
        if (!cancelled) {
          setError((err as Error).message);
        }
      } finally {
        if (!cancelled) {
          setIsLoading(false);
        }
      }
    };

    if (runId) {
      fetchRun();
    }

    return () => {
      cancelled = true;
    };
  }, [getToken, runId]);

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <Button variant="ghost" size="icon" asChild>
              <Link href="/console/helpers">
                <ArrowLeft className="h-4 w-4" />
                <span className="sr-only">Back</span>
              </Link>
            </Button>
            <h1 className="text-2xl font-bold tracking-tight">Run Details</h1>
          </div>
          <p className="text-sm text-muted-foreground">
            Inspect run status, outputs, events, and receipt.
          </p>
        </div>
        <div className="hidden text-xs font-mono text-muted-foreground md:block">
          Run ID: <span className="truncate">{runId}</span>
        </div>
      </div>

      {isLoading && (
        <div className="rounded-md border border-dashed p-8 text-center text-sm text-muted-foreground">
          Loading run details…
        </div>
      )}

      {!isLoading && error && (
        <div className="rounded-md border border-destructive/50 bg-destructive/10 p-4 text-sm text-destructive">
          {error}
        </div>
      )}

      {!isLoading && data && (
        <div className="grid gap-6 lg:grid-cols-[400px_1fr]">
          <div className="space-y-6">
            <RunStatus run={data} receipt={data.receipt ?? undefined} error={error} />

            <div className="rounded-lg border bg-card p-4">
              <h3 className="text-sm font-medium text-muted-foreground uppercase tracking-wider">
                Outputs (raw)
              </h3>
              <pre className="mt-2 max-h-[260px] overflow-auto rounded bg-background p-3 text-[11px] text-muted-foreground">
                {JSON.stringify(data.outputs ?? {}, null, 2)}
              </pre>
            </div>
          </div>

          <div className="space-y-6">
            <EventsTimeline events={data.events ?? []} />
          </div>
        </div>
      )}
    </div>
  );
}

