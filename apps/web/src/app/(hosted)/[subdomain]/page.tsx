import { Button } from '@ac/ui';

export default async function HostedAppPage({ params }: { params: Promise<{ subdomain: string }> }) {
  const { subdomain } = await params;
  return (
    <main className="mx-auto max-w-2xl px-6 py-12">
      <h1 className="text-2xl font-semibold">{subdomain}</h1>
      <p className="mt-2 text-sm text-muted-foreground">Manifest-driven form goes here.</p>
      <form className="mt-6 space-y-4">
        <input className="w-full rounded border px-3 py-2" placeholder="Example input" />
        <Button type="submit">Run</Button>
      </form>
    </main>
  );
}
