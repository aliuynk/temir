'use client';

import { useAuth } from '@clerk/nextjs';
import { useRouter } from 'next/navigation';
import { useEffect, useMemo, useCallback } from 'react';

import { Alert, AlertDescription, AlertTitle } from '@ac/ui';
import { TriangleAlert } from 'lucide-react';

import { serializeManifestInputs } from '@/features/manifest-form';
import { formatPriceLabel, useRunEngine } from '@/features/run-engine';
import { useCurrentTenantId } from '@/stores/auth-store';

import {
  createRun,
  getRun,
  RunRequestSource,
  type CreateRunPayload,
  type RunSourceDto,
} from '../../api';
import type { ConsoleHelper } from '../../data/helpers';
import { EventsTimeline } from './events-timeline';
import { ManifestForm } from './manifest-form';
import { ResultsViewer } from './results-viewer';
import { RunStatus } from './run-status';

interface HelperRunnerProps {
  helper: ConsoleHelper;
}

export default function HelperRunner({ helper }: HelperRunnerProps) {
  const { getToken } = useAuth();
  const router = useRouter();
  const tenantId = useCurrentTenantId();

  // Redirect to onboarding if no tenant is selected
  useEffect(() => {
    if (tenantId === null) {
      router.push('/onboarding');
    }
  }, [tenantId, router]);

  // Show error if no tenant (shouldn't happen with proper onboarding)
  if (!tenantId) {
    return (
      <Alert variant="destructive">
        <TriangleAlert className="h-4 w-4" />
        <AlertTitle>No workspace selected</AlertTitle>
        <AlertDescription>
          Please select or create a workspace to run helpers.
        </AlertDescription>
      </Alert>
    );
  }

  const buildPayload = useMemo(
    () => (values: Record<string, unknown>): CreateRunPayload =>
      buildCreateRunPayload(helper, values, tenantId),
    [helper, tenantId],
  );

  // Ensure tenantId is always sent when fetching run snapshots
  const getRunWithTenant = useCallback(
    (runId: string, options?: RequestInit) =>
      getRun(`${runId}?tenantId=${encodeURIComponent(tenantId)}`, options),
    [tenantId],
  );

  const { status, result, error, events, run } = useRunEngine({
    buildPayload,
    createRun,
    getRun: getRunWithTenant,
    getAuthToken: getToken,
  });

  const priceLabel = formatPriceLabel(helper.manifest.pricing);

  return (
    <div className="grid gap-6 lg:grid-cols-[400px_1fr]">
      <div className="space-y-6">
        <ManifestForm
          helper={helper}
          onSubmit={run}
          isRunning={status === 'running'}
          priceLabel={priceLabel}
        />
      </div>

      <div className="space-y-6">
        {result && (
          <RunStatus
            run={result.run}
            receipt={result.receipt ?? undefined}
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
  tenantId: string,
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
    tenantId,
    installId: helper.installId,
    helperId: helper.helperId,
    helperVersion: helper.version,
    surface: 'console',
    source: mapSource(helper.source),
    priceMinor,
    currency: helper.manifest.pricing?.currency ?? 'USD',
    inputs: serializeManifestInputs(values, helper.manifest.inputs),
    metadata: {
      user: {
        id: 'console_user_demo',
        role: 'builder',
        locale: 'en-US',
      },
    },
    runToken: crypto.randomUUID(),
  };
}

function mapSource(source: ConsoleHelper['source']): RunSourceDto {
  switch (source) {
    case 'openai':
      return RunRequestSource.openai_workflow;
    case 'external_http':
      return RunRequestSource.external_http;
    case 'huggingface':
      return RunRequestSource.huggingface_model;
    case 'custom':
      return RunRequestSource.external_http;
    case 'n8n':
    default:
      return RunRequestSource.n8n;
  }
}
