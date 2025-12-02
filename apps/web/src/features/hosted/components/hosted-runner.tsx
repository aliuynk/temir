'use client';

import { createRun, getRun, RunRequestSource, type CreateRunPayload } from '@/features/console/api';
import { EventsTimeline } from '@/features/console/components/runner/events-timeline';
import { ResultsViewer } from '@/features/console/components/runner/results-viewer';
import { RunStatus } from '@/features/console/components/runner/run-status';
import { ManifestForm } from '@/features/manifest-form';
import { formatPriceLabel, useRunEngine } from '@/features/run-engine';
import type { HelperManifest } from '@ac/types';

type Surface = 'hosted' | 'embed';

interface RunnerHelper {
  helperId: string;
  version: string;
  manifest: HelperManifest;
}

interface HostedRunnerProps {
  helper: RunnerHelper;
  installId: string;
  surface: Surface;
}

export function HostedRunner({ helper, installId, surface, tenantId }: HostedRunnerProps & { tenantId?: string }) {
  const buildPayload = (values: Record<string, unknown>): CreateRunPayload =>
    buildCreateRunPayload(helper, installId, surface, tenantId, values);

  const getRunWithTenant = (runId: string, options?: RequestInit) => {
    if (!tenantId) {
      throw new Error('tenantId is required to fetch hosted run details');
    }
    return getRun(`${runId}?tenantId=${encodeURIComponent(tenantId)}`, options);
  };

  const { status, result, error, events, run } = useRunEngine({
    buildPayload,
    createRun,
    getRun: getRunWithTenant,
  });

  const priceLabel = formatPriceLabel(helper.manifest.pricing);

  return (
    <div className="grid gap-6 lg:grid-cols-[400px_1fr]">
      <div className="space-y-6">
        <ManifestForm
          inputs={helper.manifest.inputs}
          onSubmit={run}
          isSubmitting={status === 'running'}
          badgeText={priceLabel}
          submitLabel={surface === 'embed' ? 'Run' : 'Run Helper'}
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
  helper: RunnerHelper,
  installId: string,
  surface: Surface,
  tenantId: string | undefined,
  values: Record<string, unknown>,
): CreateRunPayload {
  const pricing = helper.manifest.pricing;
  const priceMinor =
    pricing?.model === 'per_run'
      ? pricing.amount_minor
      : pricing?.model === 'hybrid'
        ? pricing.base_minor + pricing.per_run_minor
        : pricing?.model === 'credit_bucket'
          ? pricing.package_minor
          : 0;

  return {
    tenantId: tenantId ?? '',
    installId,
    helperId: helper.helperId,
    helperVersion: helper.version,
    surface,
    source: RunRequestSource.n8n,
    priceMinor,
    currency: pricing?.currency ?? 'USD',
    inputs: values,
    metadata: {
      user: {
        id: surface === 'embed' ? 'embed_user' : 'hosted_user',
        role: 'end_user',
      },
    },
    runToken: crypto.randomUUID(),
  };
}
