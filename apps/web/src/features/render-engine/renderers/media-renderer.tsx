'use client';

import type { RenderableOutput, RenderOptions } from '../types';

interface MediaRendererProps {
  output: RenderableOutput;
  options: RenderOptions;
}

/**
 * Renders audio and video outputs with native HTML5 controls.
 */
export function MediaRenderer({ output, options }: MediaRendererProps) {
  const src = getMediaSrc(output);
  const isVideo = output.contentType.startsWith('video/');
  const metadata = output.metadata ?? {};

  if (!src) {
    return (
      <div className="flex items-center justify-center h-32 bg-muted rounded text-muted-foreground text-sm">
        No media data available
      </div>
    );
  }

  if (isVideo) {
    return (
      <div className="space-y-2">
        <video
          src={src}
          controls
          className="max-w-full rounded-lg"
          style={{ maxHeight: options.maxHeight ?? 480 }}
        />
        {metadata.duration_seconds && (
          <div className="text-xs text-muted-foreground">
            Duration: {formatDuration(metadata.duration_seconds as number)}
            {metadata.resolution && ` · ${String(metadata.resolution)}`}
          </div>
        )}
        {options.allowDownload && (
          <a
            href={src}
            download
            className="text-xs text-primary hover:underline"
          >
            Download video
          </a>
        )}
      </div>
    );
  }

  return (
    <div className="space-y-2">
      <audio src={src} controls className="w-full" />
      {metadata.duration_seconds && (
        <div className="text-xs text-muted-foreground">
          Duration: {formatDuration(metadata.duration_seconds as number)}
          {metadata.sample_rate && ` · ${String(metadata.sample_rate)} Hz`}
        </div>
      )}
      {options.allowDownload && (
        <a
          href={src}
          download
          className="text-xs text-primary hover:underline"
        >
          Download audio
        </a>
      )}
    </div>
  );
}

function getMediaSrc(output: RenderableOutput): string | null {
  if (output.data.kind === 'url') return output.data.url;
  if (output.data.kind === 'inline') {
    return `data:${output.contentType};base64,${output.data.value}`;
  }
  return null;
}

function formatDuration(seconds: number): string {
  const mins = Math.floor(seconds / 60);
  const secs = Math.floor(seconds % 60);
  return `${mins}:${secs.toString().padStart(2, '0')}`;
}
