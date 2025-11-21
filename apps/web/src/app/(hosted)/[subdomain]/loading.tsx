export default function HostedAppLoading() {
  return (
    <main className="mx-auto max-w-5xl px-6 py-12 space-y-4">
      <div className="space-y-2 animate-pulse">
        <div className="h-4 w-24 rounded bg-muted" />
        <div className="h-8 w-64 rounded bg-muted" />
        <div className="h-4 w-96 rounded bg-muted" />
      </div>
      <div className="h-[480px] rounded-lg border border-dashed bg-muted/60 animate-pulse" />
    </main>
  );
}
