import { getCatalogHelper, getCatalogHelpers } from '@ac/api-client';
import type { HelperManifest } from '@ac/types';
import type { Category, MarketplaceHelper } from '../types';

export async function fetchMarketplaceHelpers(): Promise<MarketplaceHelper[]> {
  const helpers = await getCatalogHelpers();
  return helpers.map(mapCatalogToMarketplace);
}

export async function fetchMarketplaceHelper(id: string): Promise<MarketplaceHelper | undefined> {
  try {
    const helper = await getCatalogHelper(id);
    return mapCatalogToMarketplace(helper);
  } catch {
    return undefined;
  }
}

export function buildCategories(helpers: MarketplaceHelper[]): Category[] {
  const counts = new Map<string, number>();
  helpers.forEach((helper) => {
    const cats = helper.manifest.categories ?? [];
    cats.forEach((cat) => counts.set(cat, (counts.get(cat) ?? 0) + 1));
  });

  const categories: Category[] = [
    { id: 'all', label: 'All Helpers', count: helpers.length },
    ...Array.from(counts.entries()).map(([id, count]) => ({
      id,
      label: id.replace(/-/g, ' '),
      count,
    })),
  ];
  return categories;
}

function mapCatalogToMarketplace(helper: {
  helperId: string;
  version: string;
  manifest: HelperManifest;
  createdAt?: string;
}): MarketplaceHelper {
  return {
    id: helper.helperId,
    version: helper.version,
    name: helper.manifest.name,
    description: helper.manifest.description ?? '',
    manifest: helper.manifest,
    categories: helper.manifest.categories ?? [],
    createdAt: helper.createdAt ?? new Date().toISOString(),
    updatedAt: helper.createdAt ?? new Date().toISOString(),
  };
}
