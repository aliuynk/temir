/**
 * Render Engine types — defines the contract between model outputs
 * and visual presentation components.
 */

export type RenderMode =
  | 'static'
  | 'streaming'
  | 'progressive'
  | 'interactive'
  | 'reactive'
  | 'composite';

export type Surface = 'console' | 'slack' | 'api' | 'embed' | 'mobile';

export interface RenderableOutput {
  /** Unique identifier for this output within the run */
  id: string;
  /** MIME content type */
  contentType: string;
  /** Output data (inline value, URL, or composite parts) */
  data: OutputData;
  /** Additional metadata */
  metadata?: Record<string, unknown>;
  /** Label for display */
  label?: string;
  /** Which model produced this output */
  sourceModel?: string;
  /** Resolved render mode */
  renderMode?: RenderMode;
}

export type OutputData =
  | { kind: 'inline'; value: string }
  | { kind: 'url'; url: string; expiresAt?: string }
  | { kind: 's3'; bucket: string; key: string }
  | { kind: 'parts'; parts: RenderableOutput[] };

export interface RenderOptions {
  surface: Surface;
  maxWidth?: number;
  maxHeight?: number;
  theme: 'light' | 'dark';
  allowDownload: boolean;
  allowFullscreen: boolean;
  showCostOverlay: boolean;
  interactionEnabled: boolean;
}

export interface RenderResult {
  mode: RenderMode;
  contentType: string;
  element: React.ReactNode;
  exportFormats?: string[];
}
