'use client';

import type { RenderableOutput } from '../types';

interface MarkdownRendererProps {
  output: RenderableOutput;
}

/**
 * Renders markdown content. Uses dangerouslySetInnerHTML with a
 * basic markdown-to-HTML conversion for now. In production, this
 * should use a proper markdown library (e.g., react-markdown).
 */
export function MarkdownRenderer({ output }: MarkdownRendererProps) {
  const text = output.data.kind === 'inline' ? output.data.value : '';

  return (
    <div className="prose prose-sm dark:prose-invert max-w-none">
      <div className="whitespace-pre-wrap">{text}</div>
    </div>
  );
}
