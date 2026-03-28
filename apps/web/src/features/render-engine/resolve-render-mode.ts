import type { RenderMode, RenderableOutput, Surface } from './types';

/**
 * Resolves the best render mode for a given output based on its
 * content type, capabilities, and target surface.
 *
 * The render mode determines which renderer component is used.
 */
export function resolveRenderMode(
  output: RenderableOutput,
  surface: Surface = 'console',
): RenderMode {
  if (output.renderMode) return output.renderMode;

  const { contentType, data } = output;

  if (data.kind === 'parts') {
    return 'composite';
  }

  if (contentType.startsWith('text/')) {
    return 'static';
  }

  if (contentType.startsWith('image/')) {
    if (surface === 'console') return 'interactive';
    return 'static';
  }

  if (contentType.startsWith('audio/') || contentType.startsWith('video/')) {
    return 'static';
  }

  if (contentType === 'model/gltf+json' || contentType === 'model/gltf-binary') {
    if (surface === 'console') return 'interactive';
    return 'static';
  }

  if (contentType === 'application/vnd.temir.chart') {
    if (surface === 'console') return 'interactive';
    return 'static';
  }

  if (contentType === 'application/vnd.temir.interactive') {
    return 'interactive';
  }

  if (contentType === 'application/vnd.temir.composite') {
    return 'composite';
  }

  if (contentType === 'application/json') {
    return 'static';
  }

  return 'static';
}

/**
 * Detect the content type from output data when not explicitly provided.
 */
export function detectContentType(output: RenderableOutput): string {
  if (output.contentType) return output.contentType;

  const data = output.data;

  if (data.kind === 'url') {
    const url = data.url.toLowerCase();
    if (url.endsWith('.png') || url.endsWith('.jpg') || url.endsWith('.jpeg'))
      return 'image/png';
    if (url.endsWith('.svg')) return 'image/svg+xml';
    if (url.endsWith('.webp')) return 'image/webp';
    if (url.endsWith('.mp4')) return 'video/mp4';
    if (url.endsWith('.webm')) return 'video/webm';
    if (url.endsWith('.wav')) return 'audio/wav';
    if (url.endsWith('.mp3')) return 'audio/mp3';
    if (url.endsWith('.pdf')) return 'application/pdf';
    if (url.endsWith('.gltf') || url.endsWith('.glb')) return 'model/gltf+json';
  }

  if (data.kind === 'inline') {
    const value = data.value;
    if (value.startsWith('{') || value.startsWith('[')) return 'application/json';
    if (value.startsWith('<svg')) return 'image/svg+xml';
    if (value.startsWith('<')) return 'text/html';
    if (value.startsWith('#') || value.includes('**')) return 'text/markdown';
  }

  if (data.kind === 'parts') return 'application/vnd.temir.composite';

  return 'text/plain';
}
