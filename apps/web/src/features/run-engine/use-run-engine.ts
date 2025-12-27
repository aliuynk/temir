import type {
  CreateRunPayload,
  CreateRunResponse,
  RunEvent,
  RunResponse,
  ReceiptSummary,
} from '@temir/api-client';
import type { HelperManifest } from '@temir/types';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

export type RunLifecycleStatus =
  | 'idle'
  | 'running'
  | 'succeeded'
  | 'failed'
  | 'cancelled'
  | 'refunded';

export type ConnectionMode = 'idle' | 'polling' | 'sse';

export interface RunResult {
  run: RunResponse;
  receipt?: ReceiptSummary;
  events: RunEvent[];
}

interface UseRunEngineOptions {
  buildPayload: (values: Record<string, unknown>) => CreateRunPayload;
  createRun: (
    payload: CreateRunPayload,
    options?: RequestInit,
  ) => Promise<{ data: CreateRunResponse }>;
  getRun: (runId: string, options?: RequestInit) => Promise<{ data: RunApiResponse }>;
  getAuthToken?: () => Promise<string | null | undefined>;
  pollIntervalMs?: number;
  maxIntervalMs?: number;
  maxAttempts?: number;
}

interface UseRunEngineResult {
  status: RunLifecycleStatus;
  connection: ConnectionMode;
  error: string | null;
  events: RunEvent[];
  result: RunResult | null;
  run: (values: Record<string, unknown>) => Promise<void>;
  resume: (runId: string) => Promise<void>;
  cancelClient: () => void;
}

/**
 * Shared run lifecycle hook used by console, hosted, and embed surfaces.
 * Centralizes payload construction, auth token handling, polling, and error normalization.
 */
export function useRunEngine(options: UseRunEngineOptions): UseRunEngineResult {
  const {
    buildPayload,
    createRun,
    getRun,
    getAuthToken,
    pollIntervalMs = 1500,
    maxIntervalMs = 15000,
    maxAttempts = 20,
  } = options;

  const [status, setStatus] = useState<RunLifecycleStatus>('idle');
  const [connection, setConnection] = useState<ConnectionMode>('idle');
  const [error, setError] = useState<string | null>(null);
  const [events, setEvents] = useState<RunEvent[]>([]);
  const [result, setResult] = useState<RunResult | null>(null);

  const sessionRef = useRef(0);

  useEffect(() => {
    return () => {
      sessionRef.current += 1;
    };
  }, []);

  const pollRun = useCallback(
    async (runId: string, session: number) => {
      const terminalStatuses = new Set<RunLifecycleStatus>([
        'succeeded',
        'failed',
        'cancelled',
        'refunded',
      ]);

      for (let attempt = 0; attempt < maxAttempts; attempt += 1) {
        const delay = computeBackoffDelay(pollIntervalMs, maxIntervalMs, attempt);
        await wait(delay);
        if (session !== sessionRef.current) return;

        const token = getAuthToken ? await getAuthToken() : undefined;
        const options = token ? { headers: { Authorization: `Bearer ${token}` } } : undefined;

        const { data: snapshot } = await getRun(runId, options);
        if (session !== sessionRef.current) return;

        const normalized = normalizeRunResponse(snapshot);

        setEvents(normalized.events ?? []);
        setResult({
          run: normalized.run,
          receipt: normalized.receipt,
          events: normalized.events ?? [],
        });

        const snapshotStatus = normalized.run.status as RunLifecycleStatus;
        if (terminalStatuses.has(snapshotStatus)) {
          setStatus(snapshotStatus === 'succeeded' ? 'succeeded' : 'failed');
          if (snapshotStatus !== 'succeeded') {
            setError(
              (normalized.events?.at(-1)?.detail as { message?: string } | undefined)?.message ??
                'Run failed',
            );
          }
          setConnection('idle');
          return;
        }
      }

      setStatus('failed');
      setError('Run did not finish in time.');
      setConnection('idle');
    },
    [getAuthToken, getRun, maxAttempts, maxIntervalMs, pollIntervalMs],
  );

  const run = useCallback(
    async (values: Record<string, unknown>) => {
      const session = sessionRef.current + 1;
      sessionRef.current = session;
      setStatus('running');
      setError(null);
      setEvents([]);
      setResult(null);
      setConnection('polling');

      try {
        const token = getAuthToken ? await getAuthToken() : undefined;
        const options = token ? { headers: { Authorization: `Bearer ${token}` } } : undefined;
        const payload = buildPayload(values);
        const { data: created } = await createRun(payload, options);
        if (session !== sessionRef.current) return;
        setResult({ run: created, receipt: undefined, events: [] });

        await pollRun(created.runId!, session);
      } catch (err) {
        if (session !== sessionRef.current) return;
        setStatus('failed');
        const classified = classifyError(err);
        setError(classified.message);
        setConnection('idle');
      }
    },
    [buildPayload, createRun, getAuthToken, pollRun],
  );

  const resume = useCallback(
    async (runId: string) => {
      const session = sessionRef.current + 1;
      sessionRef.current = session;
      setStatus('running');
      setError(null);
      setConnection('polling');
      try {
        const token = getAuthToken ? await getAuthToken() : undefined;
        const options = token ? { headers: { Authorization: `Bearer ${token}` } } : undefined;
        const { data: snapshot } = await getRun(runId, options);
        if (session !== sessionRef.current) return;
        const normalized = normalizeRunResponse(snapshot);
        setEvents(normalized.events ?? []);
        setResult({
          run: normalized.run,
          receipt: normalized.receipt,
          events: normalized.events ?? [],
        });
        const snapshotStatus = normalized.run.status as RunLifecycleStatus;
        if (
          snapshotStatus === 'succeeded' ||
          snapshotStatus === 'failed' ||
          snapshotStatus === 'cancelled' ||
          snapshotStatus === 'refunded'
        ) {
          setStatus(snapshotStatus === 'succeeded' ? 'succeeded' : 'failed');
          setConnection('idle');
          return;
        }
        await pollRun(runId, session);
      } catch (err) {
        if (session !== sessionRef.current) return;
        setStatus('failed');
        const classified = classifyError(err);
        setError(classified.message);
        setConnection('idle');
      }
    },
    [getAuthToken, getRun, pollRun],
  );

  const cancelClient = useCallback(() => {
    sessionRef.current += 1;
    setConnection('idle');
    setStatus('idle');
  }, []);

  return useMemo(
    () => ({
      status,
      connection,
      error,
      events,
      result,
      run,
      resume,
      cancelClient,
    }),
    [cancelClient, connection, error, events, result, resume, run, status],
  );
}

export function formatPriceLabel(pricing?: HelperManifest['pricing']): string {
  if (!pricing) return 'Custom pricing';
  if (pricing.model === 'per_run') {
    return `$${(pricing.amount_minor / 100).toFixed(2)} / run`;
  }
  if (pricing.model === 'hybrid') {
    return `$${(pricing.base_minor / 100).toFixed(2)} base + $${(pricing.per_run_minor / 100).toFixed(2)} / run`;
  }
  if (pricing.model === 'credit_bucket') {
    return `$${(pricing.package_minor / 100).toFixed(2)} per package`;
  }
  return 'Custom pricing';
}

function wait(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function computeBackoffDelay(base: number, cap: number, attempt: number) {
  const exp = base * 2 ** attempt;
  const jitter = exp * 0.2 * (Math.random() - 0.5); // ±10%
  return Math.min(cap, Math.max(base, exp + jitter));
}

function classifyError(err: unknown): {
  message: string;
  kind: 'network' | 'server' | 'validation' | 'unknown';
} {
  if (err instanceof TypeError) {
    return { message: 'Network error. Please retry.', kind: 'network' };
  }
  if (err instanceof Error) {
    const msg = err.message || 'Unknown error';
    if (/invalid response/i.test(msg) || /Unexpected token/i.test(msg)) {
      return { message: 'Invalid response from server', kind: 'validation' };
    }
    return { message: msg, kind: 'server' };
  }
  return { message: 'Unknown error', kind: 'unknown' };
}

/**
 * Normalize API responses for runs. The API returns a flat RunResponse for createRun,
 * and an object with { run, receipt, events } for getRun. This helper standardizes
 * the shape so the UI can treat it uniformly.
 */
type RunApiResponse =
  | RunResponse
  | { run: RunResponse; receipt?: ReceiptSummary; events?: RunEvent[] };

function normalizeRunResponse(data: RunApiResponse): {
  run: RunResponse;
  receipt?: ReceiptSummary;
  events?: RunEvent[];
} {
  if ((data as any).run) {
    return {
      run: (data as any).run as RunResponse,
      receipt: (data as any).receipt,
      events: (data as any).events,
    };
  }
  return {
    run: data as RunResponse,
    receipt: undefined,
    events: undefined,
  };
}
