import type { HelperManifest } from '@ac/types';
import { Card, CardContent, CardHeader, CardTitle } from '@ac/ui';
import { FileJson, FileText, Hash } from 'lucide-react';

type ManifestOutput = HelperManifest['outputs'][number];

interface ResultsViewerProps {
  outputs: ManifestOutput[];
  values?: Record<string, unknown>;
}

export function ResultsViewer({ outputs, values }: ResultsViewerProps) {
  if (!outputs.length) return null;

  if (!values) {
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
      <h3 className="text-sm font-medium text-muted-foreground uppercase tracking-wider">Outputs</h3>
      <div className="grid gap-4 sm:grid-cols-2">
        {outputs.map((output) => (
          <Card key={output.name} className="overflow-hidden">
            <CardHeader className="border-b bg-muted/40 p-3">
              <div className="flex items-center gap-2">
                <OutputIcon type={output.type} />
                <CardTitle className="text-sm font-medium">{output.label ?? output.name}</CardTitle>
              </div>
            </CardHeader>
            <CardContent className="p-3">
              <OutputValue output={output} value={values[output.name]} />
              {output.description && (
                <p className="mt-2 text-xs text-muted-foreground">{output.description}</p>
              )}
            </CardContent>
          </Card>
        ))}
      </div>
    </div>
  );
}

function OutputIcon({ type }: { type: string }) {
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
    return <span className="text-sm text-muted-foreground italic">Empty</span>;
  }

  switch (output.type) {
    case 'string':
    case 'number':
      return <p className="text-sm font-medium">{String(value)}</p>;
    case 'boolean':
      return (
        <span className={`inline-flex items-center rounded-full px-2 py-0.5 text-xs font-medium ${value ? 'bg-green-100 text-green-700' : 'bg-slate-100 text-slate-700'}`}>
          {value ? 'True' : 'False'}
        </span>
      );
    case 'json':
      return (
        <pre className="max-h-[200px] overflow-auto rounded bg-slate-950 p-2 text-[10px] text-slate-50">
          {JSON.stringify(value, null, 2)}
        </pre>
      );
    case 'file':
      if (typeof value === 'string') {
        return (
          <a href={value} target="_blank" rel="noreferrer" className="text-sm font-medium text-primary hover:underline">
            Download File
          </a>
        );
      }
      return <span className="text-sm text-muted-foreground">Pending...</span>;
    default:
      return <span className="text-sm">{String(value)}</span>;
  }
}

