'use client';

import { useState } from 'react';

import { Button } from '@temir/ui/button';

import type { RenderableOutput } from '../types';

interface JsonRendererProps {
  output: RenderableOutput;
}

/**
 * Renders JSON output as a collapsible tree view.
 */
export function JsonRenderer({ output }: JsonRendererProps) {
  const [collapsed, setCollapsed] = useState(false);
  const text =
    output.data.kind === 'inline'
      ? output.data.value
      : JSON.stringify(output.data, null, 2);

  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    parsed = text;
  }

  const formatted = JSON.stringify(parsed, null, 2);

  return (
    <div className="relative group">
      <div className="flex gap-2 mb-2">
        <Button
          variant="ghost"
          size="sm"
          onClick={() => setCollapsed((c) => !c)}
          className="text-xs"
        >
          {collapsed ? 'Expand' : 'Collapse'}
        </Button>
        <Button
          variant="ghost"
          size="sm"
          onClick={() => navigator.clipboard.writeText(formatted)}
          className="text-xs"
        >
          Copy
        </Button>
      </div>
      <pre
        className={`text-xs bg-muted p-3 rounded-lg overflow-x-auto font-mono ${
          collapsed ? 'max-h-20 overflow-hidden' : 'max-h-96 overflow-y-auto'
        }`}
      >
        {formatted}
      </pre>
    </div>
  );
}
