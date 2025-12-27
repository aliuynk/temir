import { getHostedApp } from '@temir/api-client';
import type { HelperManifest } from '@temir/types';
import { notFound } from 'next/navigation';

import { HostedRunner } from '@/features/hosted/components/hosted-runner';

export default async function HostedAppPage({
  params,
}: {
  params: Promise<{ subdomain: string }>;
}) {
  const { subdomain } = await params;

  let app;
  try {
    const response = await getHostedApp(subdomain);
    app = response.data;
  } catch {
    notFound();
  }

  return (
    <main className="mx-auto max-w-5xl px-6 py-12 space-y-4">
      <div className="space-y-1">
        <p className="text-xs uppercase tracking-wider text-muted-foreground">Hosted App</p>
        <h1 className="text-3xl font-semibold">
          {(app.manifest as unknown as HelperManifest)?.name ?? 'App'}
          <span className="ml-2 text-sm font-normal text-muted-foreground">({app.subdomain})</span>
        </h1>
        <p className="text-sm text-muted-foreground">
          {(app.manifest as unknown as HelperManifest)?.description ?? ''}
        </p>
      </div>

      <HostedRunner
        helper={{
          helperId: app.helperId ?? '',
          version: app.helperVersion ?? '0.0.0',
          manifest: app.manifest as unknown as HelperManifest,
        }}
        installId={app.installId ?? ''}
        tenantId={app.tenantId ?? ''}
        surface="hosted"
      />
    </main>
  );
}
