'use client';

import { useAuth } from '@clerk/nextjs';
import { getCatalogHelper, listInstalls } from '@temir/api-client';
import type { HelperManifest } from '@temir/types';
import { Alert, AlertDescription, AlertTitle, Badge, Button, Skeleton } from '@temir/ui';
import { ArrowLeft, TriangleAlert } from 'lucide-react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { Suspense, useEffect, useState } from 'react';

import HelperRunner from '@/features/console/components/runner/helper-runner';
import type { ConsoleHelper } from '@/features/console/data/helpers';
import { useAuthStore } from '@/stores';

function HelperRunnerPageContent({ helperId }: { helperId: string }) {
  const { getToken } = useAuth();
  const router = useRouter();
  const searchParams = useSearchParams();
  const { currentTenant } = useAuthStore();

  const [helper, setHelper] = useState<ConsoleHelper | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Get installId from URL if provided, otherwise we'll look it up
  const installIdFromUrl = searchParams.get('installId');

  useEffect(() => {
    async function loadHelper() {
      if (!currentTenant) {
        setError('No workspace selected');
        setLoading(false);
        return;
      }

      try {
        const token = await getToken();
        if (!token) {
          router.push('/sign-in');
          return;
        }

        // Fetch catalog helper
        const catalogResponse = await getCatalogHelper(helperId);
        const catalogHelper = catalogResponse.data;

        // Determine install ID
        let installId = installIdFromUrl;

        if (!installId) {
          // Look up install for this helper in the current tenant
          const { data: installsResponse } = await listInstalls(
            {
              tenantId: currentTenant.id,
              helperId,
              surface: 'console',
            },
            {
              headers: {
                Authorization: `Bearer ${token}`,
              },
            },
          );

          const installs = installsResponse.installs ?? [];
          if (installs.length === 0) {
            setError(
              `Helper "${helperId}" is not installed in this workspace. Please install it from the marketplace first.`,
            );
            setLoading(false);
            return;
          }

          installId = installs[0]?.installId ?? null;
        }

        if (!installId) {
          setError('Could not determine install ID for this helper');
          setLoading(false);
          return;
        }

        // Build ConsoleHelper object
        const manifest = catalogHelper.manifest as unknown as HelperManifest | undefined;

        const consoleHelper: ConsoleHelper = {
          helperId: catalogHelper.helperId ?? helperId,
          version: catalogHelper.version ?? '0.0.0',
          name: manifest?.name ?? helperId,
          description: manifest?.description ?? '',
          source: inferSource(helperId, manifest),
          surfaces: (manifest?.surfaces ?? ['console']) as ConsoleHelper['surfaces'],
          manifest: manifest!,
          installId,
          createdAt: catalogHelper.createdAt,
          updatedAt: catalogHelper.createdAt,
        };

        setHelper(consoleHelper);
      } catch (err) {
        console.error('Failed to load helper:', err);
        setError(err instanceof Error ? err.message : 'Failed to load helper');
      } finally {
        setLoading(false);
      }
    }

    loadHelper();
  }, [helperId, installIdFromUrl, currentTenant, getToken, router]);

  if (loading) {
    return (
      <div className="space-y-6">
        <div className="flex flex-col gap-4 border-b pb-6 md:flex-row md:items-center md:justify-between">
          <div className="space-y-2">
            <Skeleton className="h-8 w-64" />
            <Skeleton className="h-4 w-96" />
          </div>
        </div>
        <div className="grid gap-6 lg:grid-cols-[400px_1fr]">
          <Skeleton className="h-[400px]" />
          <Skeleton className="h-[400px]" />
        </div>
      </div>
    );
  }

  if (error) {
    return (
      <div className="space-y-6">
        <Button variant="ghost" asChild>
          <Link href="/console/helpers">
            <ArrowLeft className="mr-2 h-4 w-4" />
            Back to Helpers
          </Link>
        </Button>
        <Alert variant="destructive">
          <TriangleAlert className="h-4 w-4" />
          <AlertTitle>Error</AlertTitle>
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      </div>
    );
  }

  if (!helper) {
    return (
      <div className="space-y-6">
        <Button variant="ghost" asChild>
          <Link href="/console/helpers">
            <ArrowLeft className="mr-2 h-4 w-4" />
            Back to Helpers
          </Link>
        </Button>
        <Alert>
          <AlertTitle>Helper not found</AlertTitle>
          <AlertDescription>
            The helper "{helperId}" could not be found or is not installed in your workspace.
          </AlertDescription>
        </Alert>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 border-b pb-6 md:flex-row md:items-center md:justify-between">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <Button variant="ghost" size="icon" asChild className="mr-2">
              <Link href="/console/helpers">
                <ArrowLeft className="h-4 w-4" />
              </Link>
            </Button>
            <h2 className="text-2xl font-bold tracking-tight">{helper.name}</h2>
            <Badge variant="outline">v{helper.version}</Badge>
          </div>
          <p className="text-muted-foreground ml-12">{helper.description}</p>
        </div>
        <div className="flex items-center gap-2">
          <Badge variant="secondary" className="uppercase">
            {helper.source}
          </Badge>
        </div>
      </div>
      <HelperRunner helper={helper} />
    </div>
  );
}

export default function HelperRunnerPage({ params }: { params: Promise<{ helperId: string }> }) {
  const [helperId, setHelperId] = useState<string | null>(null);

  useEffect(() => {
    params.then((p) => setHelperId(p.helperId));
  }, [params]);

  if (!helperId) {
    return (
      <div className="space-y-6">
        <Skeleton className="h-8 w-64" />
        <Skeleton className="h-[400px]" />
      </div>
    );
  }

  return (
    <Suspense
      fallback={
        <div className="space-y-6">
          <Skeleton className="h-8 w-64" />
          <Skeleton className="h-[400px]" />
        </div>
      }
    >
      <HelperRunnerPageContent helperId={helperId} />
    </Suspense>
  );
}

type ManifestWithSource = HelperManifest & { source?: { type?: string } };

function inferSource(helperId: string, manifest?: HelperManifest): ConsoleHelper['source'] {
  const typedManifest = manifest as ManifestWithSource | undefined;
  if (typedManifest?.source?.type) {
    const type = typedManifest.source.type.toLowerCase();
    if (type === 'n8n') return 'n8n';
    if (type === 'openai' || type === 'openai_assistant') return 'openai';
    if (type === 'external_http' || type === 'http') return 'external_http';
    if (type === 'huggingface' || type === 'hf') return 'huggingface';
  }
  if (helperId.includes('slack') || helperId.includes('summarizer')) {
    return 'external_http';
  }
  return 'n8n';
}
