import { getCatalogHelper, getCatalogHelpers } from '@ac/api-client';
import type { HelperManifest } from '@ac/types';

export type HelperSource = 'n8n' | 'openai' | 'external_http' | 'huggingface' | 'custom';
export type HelperSurface = 'console' | 'slack' | 'hosted' | 'embed' | 'api';

export interface ConsoleHelper {
  helperId: string;
  version: string;
  name: string;
  description: string;
  source: HelperSource;
  surfaces: HelperSurface[];
  manifest: HelperManifest;
  installId: string;
  createdAt?: string;
  updatedAt?: string;
}

const DEFAULT_INSTALLS: Record<string, string> = {
  'invoice-helper': 'inst_console_invoice',
  'slack-summarizer': 'inst_console_slack_summarizer',
};

const DEFAULT_SOURCE: Record<string, HelperSource> = {
  'invoice-helper': 'n8n',
  'slack-summarizer': 'external_http',
};

export async function getConsoleHelpers(): Promise<ConsoleHelper[]> {
  const helpers = await getCatalogHelpers();
  return helpers
    .map(mapCatalogHelperToConsole)
    .filter((helper): helper is ConsoleHelper => Boolean(helper.installId));
}

export async function getConsoleHelper(id: string): Promise<ConsoleHelper | undefined> {
  const helper = await getCatalogHelper(id).catch(() => undefined);
  if (!helper) return undefined;
  return mapCatalogHelperToConsole(helper) ?? undefined;
}

function mapCatalogHelperToConsole(helper: {
  helperId: string;
  version: string;
  manifest: HelperManifest;
  createdAt?: string;
}): ConsoleHelper | null {
  const installId = DEFAULT_INSTALLS[helper.helperId];
  if (!installId) {
    return null;
  }

  return {
    helperId: helper.helperId,
    version: helper.version,
    name: helper.manifest.name,
    description: helper.manifest.description ?? '',
    source: DEFAULT_SOURCE[helper.helperId] ?? 'n8n',
    surfaces: Array.from(new Set<HelperSurface>(['console', ...helper.manifest.surfaces])),
    manifest: helper.manifest,
    installId,
    createdAt: helper.createdAt,
    updatedAt: helper.createdAt,
  };
}
