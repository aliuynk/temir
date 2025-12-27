import { Badge, cn } from '@temir/ui';
import { motion } from 'framer-motion';
import { CheckCircle2, Circle, Clock, XCircle } from 'lucide-react';

import type { RunEvent } from '../../api';

export function EventsTimeline({ events }: { events: RunEvent[] }) {
  if (events.length === 0) {
    return (
      <div className="flex h-[200px] flex-col items-center justify-center rounded-md border border-dashed p-8 text-center animate-in fade-in-50">
        <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-muted">
          <Clock className="h-6 w-6 text-muted-foreground" />
        </div>
        <h3 className="mt-4 text-lg font-semibold">No events yet</h3>
        <p className="mb-4 mt-2 text-sm text-muted-foreground max-w-sm">
          Start a run to see execution events appear here in real-time.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <h3 className="text-sm font-medium text-muted-foreground uppercase tracking-wider">
        Execution Log
      </h3>
      <div className="space-y-4 border-l-2 border-muted pl-4 ml-2">
        {events.map((event, index) => (
          <motion.div
            key={event.eventId ?? index}
            initial={{ opacity: 0, x: -20 }}
            animate={{ opacity: 1, x: 0 }}
            transition={{ type: 'spring', stiffness: 500, damping: 30 }}
            className="relative pb-2"
          >
            <div className="absolute -left-[21px] top-1 rounded-full bg-background p-0.5">
              <EventIcon status={event.status ?? 'unknown'} />
            </div>
            <div className="rounded-md border bg-card p-3 shadow-sm">
              <div className="flex items-center justify-between gap-2">
                <Badge
                  variant="outline"
                  className={cn('capitalize', getBadgeVariant(event.status ?? 'unknown'))}
                >
                  {event.status ?? 'unknown'}
                </Badge>
                <span className="text-xs text-muted-foreground tabular-nums">
                  {event.createdAt ? new Date(event.createdAt).toLocaleTimeString() : '-'}
                </span>
              </div>
              {event.detail && (
                <div className="mt-2 rounded-md bg-muted p-2">
                  <pre className="text-[10px] text-muted-foreground overflow-x-auto">
                    {JSON.stringify(event.detail, null, 2)}
                  </pre>
                </div>
              )}
            </div>
          </motion.div>
        ))}
      </div>
    </div>
  );
}

function EventIcon({ status }: { status: string }) {
  switch (status) {
    case 'succeeded':
      return <CheckCircle2 className="h-4 w-4 text-green-500" />;
    case 'failed':
      return <XCircle className="h-4 w-4 text-destructive" />;
    case 'running':
      return <Circle className="h-4 w-4 text-blue-500 animate-pulse" />;
    default:
      return <Circle className="h-4 w-4 text-muted-foreground" />;
  }
}

function getBadgeVariant(status: string) {
  switch (status) {
    case 'succeeded':
      return 'border-green-500 text-green-600 bg-green-50 dark:bg-green-900/20';
    case 'failed':
      return 'border-destructive text-destructive bg-destructive/10';
    case 'running':
      return 'border-blue-500 text-blue-600 bg-blue-50 dark:bg-blue-900/20';
    default:
      return 'text-muted-foreground';
  }
}
