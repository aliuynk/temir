'use client';

import { useAuth } from '@clerk/nextjs';
import { useMemo, useState } from 'react';
import {
  createRun,
  getRun,
  type CreateRunPayload,
  type CreateRunResponse,
  type GetRunResponse,
  type ReceiptSummary,
  type RunEvent,
  type RunSourceDto,
} from '../../api';
import type { ConsoleHelper } from '../../data/mock-helpers';
import { EventsTimeline } from './events-timeline';
import { ManifestForm } from './manifest-form';
import { ResultsViewer } from './results-viewer';
import { RunStatus } from './run-status';

type RunStatusType = 'idle' | 'running' | 'succeeded' | 'failed' | 'cancelled' | 'refunded';

interface RunResult {
  run: CreateRunResponse | GetRunResponse['run'];
  receipt?: ReceiptSummary | null;
  events: RunEvent[];
}

interface HelperRunnerProps {
  helper: ConsoleHelper;
}

export default function HelperRunner({ helper }: HelperRunnerProps) {
  const [status, setStatus] = useState<RunStatusType>('idle');
  const [result, setResult] = useState<RunResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [events, setEvents] = useState<RunEvent[]>([]);
  const { getToken } = useAuth();

  const priceLabel = useMemo(() => {
    const amount =
      helper.manifest.pricing?.model === 'per_run'
        ? helper.manifest.pricing.amount_minor
        : undefined;
    if (!amount) return 'Custom pricing';
    return `$${(amount / 100).toFixed(2)} / run`;
  }, [helper.manifest.pricing]);

  const handleSubmit = async (values: Record<string, unknown>) => {
    setStatus('running');
    setError(null);
    setResult(null);
    setEvents([]);

    try {
      const token = await getToken();
      const payload = buildCreateRunPayload(helper, values);
      const created = await createRun(payload, token ?? undefined);
      setResult({ run: created, receipt: null, events: [] });
      await pollRun(created.runId, token ?? undefined);
    } catch (err) {
      setStatus('failed');
      setError((err as Error).message);
    }
  };

  const pollRun = async (runId: string, token?: string) => {
    const maxAttempts = 20;
    const delayMs = 1500;
    const terminalStatuses = new Set<RunStatusType>(['succeeded', 'failed', 'cancelled', 'refunded']);

    for (let attempt = 0; attempt < maxAttempts; attempt += 1) {
      await wait(delayMs);
      const snapshot = await getRun(runId, token);
      setEvents(snapshot.events);
      setResult({
        run: snapshot.run,
        receipt: snapshot.receipt ?? null,
        events: snapshot.events,
      });
      if (terminalStatuses.has(snapshot.run.status as RunStatusType)) {
        setStatus(snapshot.run.status === 'succeeded' ? 'succeeded' : 'failed');
        if (snapshot.run.status !== 'succeeded') {
          setError(snapshot.events.at(-1)?.detail?.message as string);
        }
        return;
      }
    }
    setStatus('failed');
    setError('Run did not finish in time.');
  };

  return (
    <div className="grid gap-6 lg:grid-cols-[400px_1fr]">
      <div className="space-y-6">
        <ManifestForm
          helper={helper}
          onSubmit={handleSubmit}
          isRunning={status === 'running'}
          priceLabel={priceLabel}
        />
      </div>

      <div className="space-y-6">
        {result && (
          <RunStatus
            run={result.run}
            receipt={result.receipt}
            error={error}
          />
        )}

        <div className="rounded-lg border bg-card shadow-sm">
          <div className="p-6 space-y-8">
            <ResultsViewer
              outputs={helper.manifest.outputs}
              values={result?.run.outputs ?? undefined}
            />
            <EventsTimeline events={events} />
          </div>
        </div>
      </div>
    </div>
  );
}

function buildCreateRunPayload(
  helper: ConsoleHelper,
  values: Record<string, unknown>,
): CreateRunPayload {
  const priceMinor =
    helper.manifest.pricing?.model === 'per_run'
      ? helper.manifest.pricing.amount_minor
      : helper.manifest.pricing?.model === 'hybrid'
        ? helper.manifest.pricing.base_minor + helper.manifest.pricing.per_run_minor
        : helper.manifest.pricing?.model === 'credit_bucket'
          ? helper.manifest.pricing.package_minor
          : 0;
  return {
    installId: helper.installId,
    helperId: helper.helperId,
    helperVersion: helper.version,
    surface: 'console',
    source: mapSource(helper.source),
    priceMinor,
    currency: helper.manifest.pricing?.currency ?? 'USD',
    inputs: serializeInputs(values),
    metadata: {
      user: {
        id: 'console_user_demo',
        role: 'builder',
        locale: 'en-US',
      },
    },
  };
}

function mapSource(source: ConsoleHelper['source']): RunSourceDto {
  switch (source) {
    case 'openai':
      return 'openai_workflow';
    case 'external_http':
      return 'external_http';
    case 'huggingface':
      return 'huggingface_model';
    case 'custom':
      return 'external_http';
    case 'n8n':
    default:
      return 'n8n';
  }
}

function serializeInputs(values: Record<string, unknown>): Record<string, unknown> {
  const serialized: Record<string, unknown> = {};
  const entries = Object.entries(values as Record<string, any>);
  entries.forEach(([key, value]) => {
    if (typeof value === 'object' && value !== null && 'name' in value && 'size' in value) {
      const fileValue = value as { name: string; size: number; type?: string };
      serialized[key] = {
        name: fileValue.name,
        size: fileValue.size,
        type: fileValue.type,
      };
      return;
    }
    if (typeof value === 'string') {
      if (value.trim().startsWith('{') || value.trim().startsWith('[')) {
        try {
          serialized[key] = JSON.parse(value);
          return;
        } catch {
          // fall through
        }
      }
      serialized[key] = value;
      return;
    }
    serialized[key] = value;
  });
  return serialized;
}

function wait(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

