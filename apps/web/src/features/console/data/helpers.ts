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

/**
 * Infer helper source from manifest or helper ID.
 */
type ManifestWithSource = HelperManifest & { source?: { type?: string } };

function inferHelperSource(helperId: string, manifest?: HelperManifest): HelperSource {
  const typedManifest = manifest as ManifestWithSource | undefined;
  // Check manifest source if available
  if (typedManifest?.source?.type) {
    const type = typedManifest.source.type.toLowerCase();
    if (type === 'n8n') return 'n8n';
    if (type === 'openai' || type === 'openai_assistant') return 'openai';
    if (type === 'external_http' || type === 'http') return 'external_http';
    if (type === 'huggingface' || type === 'hf') return 'huggingface';
  }
  
  // Fallback: infer from helper ID naming conventions
  if (helperId.includes('slack') || helperId.includes('summarizer')) {
    return 'external_http';
  }
  
  return 'n8n'; // Default
}

/**
 * Get console helpers with their install IDs.
 * 
 * This function fetches helpers from the catalog and matches them
 * with the provided install mapping for the current tenant.
 * 
 * @param installMapping Map of helperId -> installId for the current tenant
 */
export async function getConsoleHelpersWithInstalls(
  installMapping: Map<string, string>,
): Promise<ConsoleHelper[]> {
  const { data: helpers } = await getCatalogHelpers();
  
  return helpers
    .map((helper) => mapCatalogHelperToConsole(helper, installMapping))
    .filter((helper): helper is ConsoleHelper => helper !== null);
}

/**
 * Get a single console helper with its install ID.
 * 
 * @param helperId The helper ID
 * @param installId The install ID for this helper in the current tenant
 */
export async function getConsoleHelperWithInstall(
  helperId: string,
  installId: string,
): Promise<ConsoleHelper | undefined> {
  const response = await getCatalogHelper(helperId).catch(() => undefined);
  if (!response) return undefined;
  
  // Create a mapping with just this helper
  const mapping = new Map([[helperId, installId]]);
  return mapCatalogHelperToConsole(response.data, mapping) ?? undefined;
}

function mapCatalogHelperToConsole(
  helper: CatalogHelper,
  installMapping: Map<string, string>,
): ConsoleHelper | null {
  const helperId = helper.helperId ?? '';
  const installId = installMapping.get(helperId);
  
  // No install for this helper in the current tenant
  if (!installId) {
    return null;
  }

  const manifest = helper.manifest as unknown as HelperManifest;

  return {
    helperId,
    version: helper.version ?? '0.0.0',
    name: manifest?.name ?? helperId,
    description: manifest?.description ?? '',
    source: inferHelperSource(helperId, manifest),
    surfaces: Array.from(new Set<HelperSurface>(['console', ...(manifest?.surfaces ?? [])])),
    manifest: manifest,
    installId,
    createdAt: helper.createdAt,
    updatedAt: helper.createdAt,
  };
}
