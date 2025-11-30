'use client';

import { useAuth } from '@clerk/nextjs';
import { useEffect, useMemo, useState } from 'react';

import { getCatalogHelpers, type CatalogHelper } from '@ac/api-client';
import type { HelperManifest } from '@ac/types';
import {
  Alert,
  AlertDescription,
  AlertTitle,
  Badge,
  Button,
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
  Skeleton,
} from '@ac/ui';
import { ArrowRight, Package, Plus, TriangleAlert } from 'lucide-react';
import Link from 'next/link';

import { useInstalls } from '@/features/console/hooks/use-installs';
import { useAuthStore } from '@/stores';

interface ConsoleHelper {
  helperId: string;
  version: string;
  name: string;
  description: string;
  source: string;
  surfaces: string[];
  installId: string;
  createdAt?: string;
  updatedAt?: string;
}

export default function ConsoleHelpersPage() {
  const { getToken } = useAuth();
  const { currentTenant } = useAuthStore();
  const { data: installsData, isLoading: installsLoading, error: installsError } = useInstalls({ surface: 'console' });
  
  // Derive installs and mapping from query result
  const installs = installsData?.installs ?? [];
  const installMapping = useMemo(() => {
    const mapping = new Map<string, string>();
    for (const install of installs) {
      mapping.set(install.helperId, install.installId);
    }
    return mapping;
  }, [installs]);

  const [helpers, setHelpers] = useState<ConsoleHelper[]>([]);
  const [catalogHelpers, setCatalogHelpers] = useState<CatalogHelper[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Fetch catalog helpers
  useEffect(() => {
    async function fetchCatalog() {
      try {
        const { data } = await getCatalogHelpers();
        setCatalogHelpers(data);
      } catch (err) {
        console.error('Failed to fetch catalog:', err);
        setError(err instanceof Error ? err.message : 'Failed to load helpers');
      }
    }

    fetchCatalog();
  }, []);

  // Merge catalog with installs when both are loaded
  useEffect(() => {
    if (installsLoading || catalogHelpers.length === 0) {
      return;
    }

    const consoleHelpers: ConsoleHelper[] = [];

    for (const helper of catalogHelpers) {
      const helperId = helper.helperId ?? '';
      const installId = installMapping.get(helperId);

      // Only show helpers that are installed for this tenant
      if (!installId) {
        continue;
      }

      const manifest = helper.manifest as unknown as HelperManifest | undefined;

      consoleHelpers.push({
        helperId,
        version: helper.version ?? '0.0.0',
        name: manifest?.name ?? helperId,
        description: manifest?.description ?? '',
        source: inferSource(helperId, manifest),
        surfaces: manifest?.surfaces ?? ['console'],
        installId,
        createdAt: helper.createdAt,
        updatedAt: helper.createdAt,
      });
    }

    setHelpers(consoleHelpers);
    setLoading(false);
  }, [installsLoading, catalogHelpers, installMapping]);

  // Show loading state
  if (loading || installsLoading) {
    return (
      <div className="space-y-8">
        <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
          <div>
            <h2 className="text-2xl font-bold tracking-tight">Console Runner</h2>
            <p className="text-muted-foreground">
              Run helpers directly, inspect outputs, and review receipts.
            </p>
          </div>
        </div>
        <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
          {[1, 2, 3].map((i) => (
            <Card key={i} className="flex flex-col">
              <CardHeader>
                <Skeleton className="h-6 w-3/4" />
                <Skeleton className="h-4 w-full mt-2" />
              </CardHeader>
              <CardContent className="flex-1">
                <Skeleton className="h-16 w-full" />
              </CardContent>
              <CardFooter className="border-t bg-muted/50 p-4">
                <Skeleton className="h-8 w-full" />
              </CardFooter>
            </Card>
          ))}
        </div>
      </div>
    );
  }

  // Show error state
  if (error || installsError) {
    return (
      <Alert variant="destructive">
        <TriangleAlert className="h-4 w-4" />
        <AlertTitle>Failed to load helpers</AlertTitle>
        <AlertDescription>{error || installsError?.message || 'Unknown error'}</AlertDescription>
      </Alert>
    );
  }

  // Show empty state
  if (helpers.length === 0) {
    return (
      <div className="space-y-8">
        <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
          <div>
            <h2 className="text-2xl font-bold tracking-tight">Console Runner</h2>
            <p className="text-muted-foreground">
              Run helpers directly, inspect outputs, and review receipts.
            </p>
          </div>
        </div>
        <Card className="flex flex-col items-center justify-center p-12 text-center">
          <Package className="h-12 w-12 text-muted-foreground mb-4" />
          <h3 className="text-lg font-semibold">No helpers installed</h3>
          <p className="text-muted-foreground mt-2 max-w-md">
            Your workspace doesn't have any helpers installed yet.
            Browse the marketplace to find and install helpers.
          </p>
          <Button asChild className="mt-6">
            <Link href="/marketplace">
              <Plus className="mr-2 h-4 w-4" />
              Browse Marketplace
            </Link>
          </Button>
        </Card>
      </div>
    );
  }

  return (
    <div className="space-y-8">
      <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
        <div>
          <h2 className="text-2xl font-bold tracking-tight">Console Runner</h2>
          <p className="text-muted-foreground">
            Run helpers directly, inspect outputs, and review receipts.
          </p>
        </div>
        <Button asChild variant="outline">
          <Link href="/marketplace">
            <Plus className="mr-2 h-4 w-4" />
            Add Helper
          </Link>
        </Button>
      </div>
      <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
        {helpers.map((helper) => (
          <Card key={helper.installId} className="flex flex-col">
            <CardHeader>
              <div className="flex items-start justify-between gap-4">
                <div className="space-y-1">
                  <CardTitle className="text-xl">{helper.name}</CardTitle>
                  <CardDescription className="line-clamp-2">
                    {helper.description}
                  </CardDescription>
                </div>
                <Badge variant="outline" className="uppercase shrink-0">
                  {helper.source}
                </Badge>
              </div>
            </CardHeader>
            <CardContent className="flex-1">
              <div className="grid grid-cols-2 gap-4 text-sm">
                <div>
                  <p className="text-xs font-medium text-muted-foreground uppercase tracking-wider">
                    Version
                  </p>
                  <p className="font-medium">{helper.version}</p>
                </div>
                <div>
                  <p className="text-xs font-medium text-muted-foreground uppercase tracking-wider">
                    Surfaces
                  </p>
                  <p className="font-medium">{helper.surfaces.join(', ')}</p>
                </div>
              </div>
            </CardContent>
            <CardFooter className="border-t bg-muted/50 p-4">
              <div className="flex w-full items-center justify-between">
                <span className="text-xs text-muted-foreground">
                  Updated{' '}
                  {helper.updatedAt
                    ? new Date(helper.updatedAt).toLocaleDateString()
                    : '-'}
                </span>
                <Button size="sm" variant="secondary" asChild>
                  <Link
                    href={`/console/helpers/${helper.helperId}?installId=${helper.installId}`}
                    className="gap-2"
                  >
                    Open Runner <ArrowRight className="h-3 w-3" />
                  </Link>
                </Button>
              </div>
            </CardFooter>
          </Card>
        ))}
      </div>
    </div>
  );
}

function inferSource(helperId: string, manifest?: HelperManifest): string {
  // Check if manifest has a source property (may not be in all schema versions)
  const source = (manifest as { source?: { type?: string } })?.source;
  if (source?.type) {
    return source.type;
  }
  if (helperId.includes('slack') || helperId.includes('summarizer')) {
    return 'external_http';
  }
  return 'n8n';
}
