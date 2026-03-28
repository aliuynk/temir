'use client';

import type { RenderableOutput, RenderOptions } from '../types';
import { OutputRenderer } from '../components/output-renderer';

interface CompositeRendererProps {
  output: RenderableOutput;
  options: RenderOptions;
}

/**
 * Renders composite outputs — multiple model outputs assembled into
 * a single view. Used when Temir AI directs multiple models and
 * composes their results.
 */
export function CompositeRenderer({ output, options }: CompositeRendererProps) {
  if (output.data.kind !== 'parts') {
    return <div className="text-sm text-muted-foreground">Invalid composite output</div>;
  }

  const parts = output.data.parts;

  if (parts.length === 0) {
    return <div className="text-sm text-muted-foreground">No output parts</div>;
  }

  if (parts.length === 1) {
    const [singlePart] = parts;
    if (!singlePart) {
      return <div className="text-sm text-muted-foreground">No output parts</div>;
    }

    return <OutputRenderer output={singlePart} options={options} />;
  }

  const hasPrimaryImage = parts.some((p) =>
    p.contentType.startsWith('image/'),
  );

  if (hasPrimaryImage && parts.length <= 3) {
    return <SidebarLayout parts={parts} options={options} />;
  }

  return <GridLayout parts={parts} options={options} />;
}

function SidebarLayout({
  parts,
  options,
}: {
  parts: RenderableOutput[];
  options: RenderOptions;
}) {
  const imageParts = parts.filter((p) => p.contentType.startsWith('image/'));
  const otherParts = parts.filter((p) => !p.contentType.startsWith('image/'));

  return (
    <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
      <div className="md:col-span-2">
        {imageParts.map((part, i) => (
          <OutputRenderer key={part.id ?? i} output={part} options={options} />
        ))}
      </div>
      <div className="space-y-4">
        {otherParts.map((part, i) => (
          <OutputRenderer key={part.id ?? i} output={part} options={options} />
        ))}
      </div>
    </div>
  );
}

function GridLayout({
  parts,
  options,
}: {
  parts: RenderableOutput[];
  options: RenderOptions;
}) {
  const cols = parts.length <= 2 ? 2 : parts.length <= 4 ? 2 : 3;

  return (
    <div
      className="grid gap-4"
      style={{ gridTemplateColumns: `repeat(${cols}, 1fr)` }}
    >
      {parts.map((part, i) => (
        <OutputRenderer key={part.id ?? i} output={part} options={options} />
      ))}
    </div>
  );
}
