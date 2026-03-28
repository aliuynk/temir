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
  const durationSeconds =
    typeof metadata.duration_seconds === 'number' ? metadata.duration_seconds : null;
  const resolution = typeof metadata.resolution === 'string' ? metadata.resolution : null;
  const sampleRate =
    typeof metadata.sample_rate === 'number' || typeof metadata.sample_rate === 'string'
      ? String(metadata.sample_rate)
      : null;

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
        {durationSeconds !== null && (
          <div className="text-xs text-muted-foreground">
            Duration: {formatDuration(durationSeconds)}
            {resolution ? ` · ${resolution}` : ''}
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
      {durationSeconds !== null && (
        <div className="text-xs text-muted-foreground">
          Duration: {formatDuration(durationSeconds)}
          {sampleRate ? ` · ${sampleRate} Hz` : ''}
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
