import type { HelperManifest } from '@temir/types';
import { Badge, Card, CardContent, CardHeader, CardTitle } from '@temir/ui';
import { FileJson, FileText, Hash, Link as LinkIcon } from 'lucide-react';

type ManifestOutput = HelperManifest['outputs'][number];

interface ResultsViewerProps {
  outputs: ManifestOutput[];
  values?: Record<string, unknown> | null;
}

export function ResultsViewer({ outputs, values }: ResultsViewerProps) {
  const manifestOutputs = outputs ?? [];
  const outputValues = values ?? undefined;

  const manifestKeys = new Set(manifestOutputs.map((out) => out.name));
  const additionalOutputs =
    outputValues && typeof outputValues === 'object'
      ? Object.entries(outputValues).filter(([key]) => !manifestKeys.has(key))
      : [];

  if (!manifestOutputs.length && (!outputValues || Object.keys(outputValues).length === 0)) {
    return (
      <div className="rounded-md border border-dashed p-8 text-center">
        <p className="text-sm text-muted-foreground">No outputs are defined for this helper.</p>
      </div>
    );
  }

  if (!outputValues || Object.keys(outputValues).length === 0) {
    return (
      <div className="rounded-md border border-dashed p-8 text-center">
        <p className="text-sm text-muted-foreground">
          Outputs will appear here once the run completes.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <h3 className="text-sm font-medium text-muted-foreground uppercase tracking-wider">
          Outputs
        </h3>
        <Badge variant="outline" className="text-[11px]">
          {manifestOutputs.length} defined
        </Badge>
      </div>

      {manifestOutputs.length > 0 && (
        <div className="grid gap-4 sm:grid-cols-2">
          {manifestOutputs.map((output) => (
            <Card key={output.name} className="overflow-hidden">
              <CardHeader className="border-b bg-muted/40 p-3">
                <div className="flex items-center gap-2">
                  <OutputIcon type={output.type} />
                  <CardTitle className="text-sm font-medium">
                    {output.label ?? output.name}
                  </CardTitle>
                </div>
              </CardHeader>
              <CardContent className="p-3 space-y-2">
                <OutputValue output={output} value={outputValues?.[output.name]} />
                {output.description && (
                  <p className="text-xs text-muted-foreground">{output.description}</p>
                )}
              </CardContent>
            </Card>
          ))}
        </div>
      )}

      {additionalOutputs.length > 0 && (
        <div className="rounded-lg border bg-muted/40 p-4">
          <div className="flex items-center gap-2 text-sm font-medium text-muted-foreground">
            <LinkIcon className="h-4 w-4" />
            Additional outputs
          </div>
          <pre className="mt-2 max-h-[220px] overflow-auto rounded bg-background p-3 text-[11px] text-muted-foreground font-mono">
            {safeStringify(Object.fromEntries(additionalOutputs))}
          </pre>
        </div>
      )}
    </div>
  );
}

function OutputIcon({ type }: { type: ManifestOutput['type'] }) {
  switch (type) {
    case 'json':
      return <FileJson className="h-4 w-4 text-muted-foreground" />;
    case 'number':
      return <Hash className="h-4 w-4 text-muted-foreground" />;
    default:
      return <FileText className="h-4 w-4 text-muted-foreground" />;
  }
}

function OutputValue({ output, value }: { output: ManifestOutput; value: unknown }) {
  if (value === undefined || value === null) {
    return <span className="text-sm text-muted-foreground italic">Not returned</span>;
  }

  if (output.type === 'string') {
    return <p className="text-sm font-medium whitespace-pre-wrap">{String(value)}</p>;
  }

  if (output.type === 'number') {
    return <p className="text-sm font-medium">{Number(value)}</p>;
  }

  if (output.type === 'boolean') {
    const isTrue = Boolean(value);
    return (
      <span
        className={`inline-flex items-center rounded-full px-2 py-0.5 text-xs font-medium ${isTrue ? 'bg-emerald-100 text-emerald-700' : 'bg-slate-100 text-slate-700'}`}
      >
        {isTrue ? 'True' : 'False'}
      </span>
    );
  }

  if (output.type === 'json') {
    return (
      <pre className="max-h-[220px] overflow-auto rounded bg-slate-950 p-2 text-[10px] text-slate-50">
        {safeStringify(value)}
      </pre>
    );
  }

  if (output.type === 'file') {
    const url = extractUrl(value);
    if (url) {
      return (
        <a
          href={url}
          target="_blank"
          rel="noreferrer"
          className="text-sm font-medium text-primary hover:underline"
        >
          Download file
        </a>
      );
    }
    return <span className="text-sm text-muted-foreground">Pending…</span>;
  }

  return <span className="text-sm">{String(value)}</span>;
}

function safeStringify(value: unknown): string {
  try {
    return JSON.stringify(value, null, 2);
  } catch (err) {
    return `Unserializable output: ${(err as Error).message}`;
  }
}

function extractUrl(value: unknown): string | null {
  if (typeof value === 'string') return value;
  if (
    value &&
    typeof value === 'object' &&
    'url' in value &&
    typeof (value as { url: unknown }).url === 'string'
  ) {
    return (value as { url: string }).url;
  }
  return null;
}
