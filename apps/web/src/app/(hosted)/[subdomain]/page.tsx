import { HostedRunner } from '@/features/hosted/components/hosted-runner';
import { getHostedAppBySubdomain } from '@ac/api-client';
import { notFound } from 'next/navigation';

export default async function HostedAppPage({
  params,
}: {
  params: Promise<{ subdomain: string }>;
}) {
  const { subdomain } = await params;

  let app;
  try {
    app = await getHostedAppBySubdomain(subdomain);
  } catch {
    notFound();
  }

  return (
    <main className="mx-auto max-w-5xl px-6 py-12 space-y-4">
      <div className="space-y-1">
        <p className="text-xs uppercase tracking-wider text-muted-foreground">Hosted App</p>
        <h1 className="text-3xl font-semibold">
          {app.manifest.name}
          <span className="ml-2 text-sm font-normal text-muted-foreground">({app.subdomain})</span>
        </h1>
        <p className="text-sm text-muted-foreground">{app.manifest.description}</p>
      </div>

      <HostedRunner
        helper={{ helperId: app.helperId, version: app.helperVersion, manifest: app.manifest }}
        installId={app.installId}
        surface="hosted"
      />
    </main>
  );
}
