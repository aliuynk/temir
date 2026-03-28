'use client';

import { useState } from 'react';

import { Button } from '@temir/ui/button';

import type { RenderableOutput, RenderOptions } from '../types';

interface ImageRendererProps {
  output: RenderableOutput;
  options: RenderOptions;
}

/**
 * Renders image outputs with pan/zoom controls and download.
 */
export function ImageRenderer({ output, options }: ImageRendererProps) {
  const [scale, setScale] = useState(1);
  const [isFullscreen, setIsFullscreen] = useState(false);

  const src = getImageSrc(output);
  const alt = output.label ?? output.sourceModel ?? 'Generated image';
  const metadata = output.metadata ?? {};
  const width =
    typeof metadata.width === 'number' || typeof metadata.width === 'string'
      ? String(metadata.width)
      : null;
  const height =
    typeof metadata.height === 'number' || typeof metadata.height === 'string'
      ? String(metadata.height)
      : null;
  const format = typeof metadata.format === 'string' ? metadata.format.toUpperCase() : null;

  if (!src) {
    return (
      <div className="flex items-center justify-center h-48 bg-muted rounded text-muted-foreground text-sm">
        No image data available
      </div>
    );
  }

  return (
    <div className="relative group">
      <div
        className={`overflow-hidden rounded-lg bg-muted ${
          isFullscreen
            ? 'fixed inset-0 z-50 flex items-center justify-center bg-black/90'
            : ''
        }`}
      >
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={src}
          alt={alt}
          className="max-w-full h-auto transition-transform duration-200"
          style={{
            transform: `scale(${scale})`,
            maxHeight: isFullscreen ? '90vh' : options.maxHeight ?? 600,
          }}
        />
      </div>

      {/* Controls overlay */}
      <div className="absolute bottom-2 right-2 flex gap-1 opacity-0 group-hover:opacity-100 transition-opacity">
        {options.interactionEnabled && (
          <>
            <Button
              variant="secondary"
              size="sm"
              onClick={() => setScale((s) => Math.max(0.25, s - 0.25))}
            >
              −
            </Button>
            <Button
              variant="secondary"
              size="sm"
              onClick={() => setScale(1)}
            >
              1:1
            </Button>
            <Button
              variant="secondary"
              size="sm"
              onClick={() => setScale((s) => Math.min(4, s + 0.25))}
            >
              +
            </Button>
          </>
        )}
        {options.allowFullscreen && (
          <Button
            variant="secondary"
            size="sm"
            onClick={() => setIsFullscreen((f) => !f)}
          >
            {isFullscreen ? 'Exit' : '⛶'}
          </Button>
        )}
        {options.allowDownload && (
          <Button variant="secondary" size="sm" asChild>
            <a href={src} download={`${output.id ?? 'image'}.png`}>
              ↓
            </a>
          </Button>
        )}
      </div>

      {/* Metadata bar */}
      {(width || height) && (
        <div className="text-xs text-muted-foreground mt-1 flex gap-3">
          {width && height && (
            <span>
              {width}×{height}
            </span>
          )}
          {format && <span>{format}</span>}
        </div>
      )}
    </div>
  );
}

function getImageSrc(output: RenderableOutput): string | null {
  const { data, contentType } = output;

  if (data.kind === 'url') return data.url;

  if (data.kind === 'inline') {
    if (data.value.startsWith('data:')) return data.value;
    if (data.value.startsWith('<svg')) {
      return `data:image/svg+xml;base64,${btoa(data.value)}`;
    }
    const mime = contentType || 'image/png';
    return `data:${mime};base64,${data.value}`;
  }

  return null;
}
