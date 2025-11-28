import {
  Code,
  Globe,
  Layers,
  MessageSquare,
  MonitorPlay,
  Puzzle,
  Terminal,
} from 'lucide-react';

/**
 * Surface metadata for display purposes.
 */
export interface SurfaceInfo {
  id: string;
  label: string;
  shortLabel: string;
  description: string;
  icon: React.ComponentType<{ className?: string }>;
}

/**
 * Surface definitions.
 */
const SURFACE_INFO: Record<string, SurfaceInfo> = {
  console: {
    id: 'console',
    label: 'Console Runner',
    shortLabel: 'Console',
    description: 'Run and debug inside Agent Commons',
    icon: Terminal,
  },
  slack: {
    id: 'slack',
    label: 'Slack Integration',
    shortLabel: 'Slack',
    description: 'Trigger from Slack channels and DMs',
    icon: MessageSquare,
  },
  notion: {
    id: 'notion',
    label: 'Notion Integration',
    shortLabel: 'Notion',
    description: 'Connect to Notion databases and pages',
    icon: Layers,
  },
  hosted: {
    id: 'hosted',
    label: 'Hosted App',
    shortLabel: 'Hosted',
    description: 'Deploy as a standalone web app',
    icon: Globe,
  },
  embed: {
    id: 'embed',
    label: 'Embed Widget',
    shortLabel: 'Embed',
    description: 'Add as a widget to your website',
    icon: Puzzle,
  },
  api: {
    id: 'api',
    label: 'API Access',
    shortLabel: 'API',
    description: 'Call programmatically via REST API',
    icon: Code,
  },
};

/**
 * Get surface info with fallback for unknown surfaces.
 */
export function getSurfaceInfo(surfaceId: string): SurfaceInfo {
  return (
    SURFACE_INFO[surfaceId.toLowerCase()] ?? {
      id: surfaceId,
      label: surfaceId,
      shortLabel: surfaceId,
      description: `Run via ${surfaceId}`,
      icon: MonitorPlay,
    }
  );
}
