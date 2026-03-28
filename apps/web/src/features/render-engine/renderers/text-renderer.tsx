'use client';

import type { RenderableOutput } from '../types';

interface TextRendererProps {
  output: RenderableOutput;
}

export function TextRenderer({ output }: TextRendererProps) {
  const text = extractText(output);

  return (
    <div className="relative group">
      <pre className="whitespace-pre-wrap text-sm leading-relaxed font-sans">
        {text}
      </pre>
      <button
        className="absolute top-2 right-2 opacity-0 group-hover:opacity-100 transition-opacity text-xs text-muted-foreground hover:text-foreground px-2 py-1 rounded border"
        onClick={() => navigator.clipboard.writeText(text)}
      >
        Copy
      </button>
    </div>
  );
}

function extractText(output: RenderableOutput): string {
  const { data } = output;
  if (data.kind === 'inline') return data.value;
  if (data.kind === 'url') return `[Content at ${data.url}]`;
  return JSON.stringify(data, null, 2);
}
