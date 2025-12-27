import type { CatalogHelper } from '@temir/api-client';
import { getCatalogHelper, getCatalogHelpers } from '@temir/api-client';
import type { HelperManifest } from '@temir/types';

import type { Category, MarketplaceHelper } from '../types';

export async function fetchMarketplaceHelpers(): Promise<MarketplaceHelper[]> {
  const { data: helpers } = await getCatalogHelpers();
  return helpers.map(mapCatalogToMarketplace);
}

export async function fetchMarketplaceHelper(id: string): Promise<MarketplaceHelper | undefined> {
  try {
    const { data: helper } = await getCatalogHelper(id);
    return mapCatalogToMarketplace(helper);
  } catch (error) {
    console.error('Failed to fetch helper:', error);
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

function mapCatalogToMarketplace(helper: CatalogHelper): MarketplaceHelper {
  return {
    id: helper.helperId ?? '',
    version: helper.version ?? '0.0.0',
    name: (helper.manifest as any)?.name ?? '',
    description: (helper.manifest as any)?.description ?? '',
    manifest: helper.manifest as unknown as HelperManifest,
    categories: (helper.manifest as any)?.categories ?? [],
    createdAt: helper.createdAt ?? new Date().toISOString(),
    updatedAt: helper.createdAt ?? new Date().toISOString(),
  };
}
