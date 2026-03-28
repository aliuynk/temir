'use client';

import React from 'react';

import { Card, CardContent, CardHeader, CardTitle } from '@temir/ui/card';

import {
  detectContentType,
  resolveRenderMode,
} from '../resolve-render-mode';
import type { RenderableOutput, RenderOptions } from '../types';

import { CompositeRenderer } from '../renderers/composite-renderer';
import { ImageRenderer } from '../renderers/image-renderer';
import { JsonRenderer } from '../renderers/json-renderer';
import { MarkdownRenderer } from '../renderers/markdown-renderer';
import { MediaRenderer } from '../renderers/media-renderer';
import { TextRenderer } from '../renderers/text-renderer';

interface OutputRendererProps {
  output: RenderableOutput;
  options?: Partial<RenderOptions>;
}

const DEFAULT_OPTIONS: RenderOptions = {
  surface: 'console',
  theme: 'light',
  allowDownload: true,
  allowFullscreen: true,
  showCostOverlay: false,
  interactionEnabled: true,
};

/**
 * OutputRenderer — the main entry point for the Render Engine.
 *
 * Takes a RenderableOutput (from a model adapter invocation) and
 * automatically selects the best renderer based on content type,
 * render mode, and target surface.
 */
export function OutputRenderer({ output, options = {} }: OutputRendererProps) {
  const mergedOptions = { ...DEFAULT_OPTIONS, ...options };
  const contentType = detectContentType(output);
  const renderMode = resolveRenderMode(
    { ...output, contentType },
    mergedOptions.surface,
  );

  const enrichedOutput = { ...output, contentType, renderMode };

  return (
    <Card className="overflow-hidden">
      {output.label && (
        <CardHeader className="pb-2">
          <div className="flex items-center justify-between">
            <CardTitle className="text-sm font-medium">{output.label}</CardTitle>
            {output.sourceModel && (
              <span className="text-xs text-muted-foreground">
                via {output.sourceModel}
              </span>
            )}
          </div>
        </CardHeader>
      )}
      <CardContent className={output.label ? 'pt-0' : 'pt-4'}>
        <RendererSwitch output={enrichedOutput} options={mergedOptions} />
      </CardContent>
    </Card>
  );
}

function RendererSwitch({
  output,
  options,
}: {
  output: RenderableOutput;
  options: RenderOptions;
}) {
  const { contentType, renderMode, data } = output;

  if (renderMode === 'composite' || data.kind === 'parts') {
    return <CompositeRenderer output={output} options={options} />;
  }

  if (contentType.startsWith('image/')) {
    return <ImageRenderer output={output} options={options} />;
  }

  if (contentType.startsWith('audio/') || contentType.startsWith('video/')) {
    return <MediaRenderer output={output} options={options} />;
  }

  if (contentType === 'text/markdown') {
    return <MarkdownRenderer output={output} />;
  }

  if (contentType === 'application/json') {
    return <JsonRenderer output={output} />;
  }

  return <TextRenderer output={output} />;
}
