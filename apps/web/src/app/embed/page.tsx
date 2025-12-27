'use client';

import type { HelperManifest } from '@temir/types';
import { useSearchParams } from 'next/navigation';
import { Suspense } from 'react';

import { HostedRunner } from '@/features/hosted/components/hosted-runner';
import { useHostedApp } from '@/features/hosted/hooks';

function EmbedContent() {
  const searchParams = useSearchParams();
  const subdomain = searchParams.get('subdomain') ?? undefined;
  const { data: app, error } = useHostedApp(subdomain);

  if (!subdomain) {
    return (
      <main className="mx-auto max-w-2xl px-6 py-12">
        <h1 className="text-2xl font-semibold">Embed</h1>
        <p className="mt-2 text-sm text-destructive">Missing subdomain for embed configuration.</p>
      </main>
    );
  }

  if (error) {
    return (
      <main className="mx-auto max-w-2xl px-6 py-12">
        <h1 className="text-2xl font-semibold">Embed</h1>
        <p className="mt-2 text-sm text-destructive">{(error as Error).message}</p>
      </main>
    );
  }

  if (!app) {
    return (
      <main className="mx-auto max-w-2xl px-6 py-12">
        <h1 className="text-2xl font-semibold">Embed</h1>
        <p className="mt-2 text-sm text-muted-foreground">Loading embed configuration…</p>
      </main>
    );
  }

  return (
    <main className="mx-auto max-w-5xl px-4 py-8">
      <div className="mb-6 space-y-1">
        <p className="text-xs uppercase tracking-wider text-muted-foreground">Embed Preview</p>
        <h1 className="text-2xl font-semibold">
          {(app.manifest as any)?.name ?? 'App'}
          <span className="ml-2 text-sm font-normal text-muted-foreground">(embed surface)</span>
        </h1>
      </div>
      <HostedRunner
        helper={{
          helperId: app.helperId ?? '',
          version: app.helperVersion ?? '0.0.0',
          manifest: app.manifest as unknown as HelperManifest,
        }}
        installId={app.installId ?? ''}
        tenantId={app.tenantId ?? ''}
        surface="embed"
      />
    </main>
  );
}

export default function EmbedPage() {
  return (
    <Suspense fallback={<div>Loading...</div>}>
      <EmbedContent />
    </Suspense>
  );
}
