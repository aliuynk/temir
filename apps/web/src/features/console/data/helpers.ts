import { getCatalogHelper, getCatalogHelpers, type CatalogHelper } from '@ac/api-client';
import type { HelperManifest } from '@ac/types';

export type HelperSource = 'n8n' | 'openai' | 'external_http' | 'huggingface' | 'custom';
export type HelperSurface = 'console' | 'slack' | 'hosted' | 'embed' | 'api' | 'notion';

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
  const { data: helpers } = await getCatalogHelpers();
  return helpers
    .map(mapCatalogHelperToConsole)
    .filter((helper): helper is ConsoleHelper => helper !== null);
}

export async function getConsoleHelper(id: string): Promise<ConsoleHelper | undefined> {
  const response = await getCatalogHelper(id).catch(() => undefined);
  if (!response) return undefined;
  return mapCatalogHelperToConsole(response.data) ?? undefined;
}

function mapCatalogHelperToConsole(helper: CatalogHelper): ConsoleHelper | null {
  const installId = DEFAULT_INSTALLS[helper.helperId ?? ''];
  if (!installId) {
    return null;
  }

  const manifest = helper.manifest as unknown as HelperManifest;

  return {
    helperId: helper.helperId ?? '',
    version: helper.version ?? '0.0.0',
    name: manifest?.name ?? '',
    description: manifest?.description ?? '',
    source: DEFAULT_SOURCE[helper.helperId ?? ''] ?? 'n8n',
    surfaces: Array.from(new Set<HelperSurface>(['console', ...(manifest?.surfaces ?? [])])),
    manifest: manifest,
    installId,
    createdAt: helper.createdAt,
    updatedAt: helper.createdAt,
  };
}
