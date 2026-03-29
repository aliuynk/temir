import { useQuery } from '@tanstack/react-query';
import { discoverCatalogHelpers, type CatalogDiscoveryFilters } from '@temir/api-client';
import type { HelperManifest } from '@temir/types';

export const catalogKeys = {
  all: ['catalog'] as const,
  helpers: (filters?: CatalogDiscoveryFilters) => [...catalogKeys.all, 'helpers', filters] as const,
};

export interface CatalogHelperListItem {
  helperId: string;
  version?: string;
  createdAt?: string;
  manifest?: HelperManifest;
}

export interface CatalogHelpersResponse {
  helpers: CatalogHelperListItem[];
}

export function useHelpers(filters: CatalogDiscoveryFilters = {}) {
  return useQuery<CatalogHelpersResponse, Error>({
    queryKey: catalogKeys.helpers(filters),
    queryFn: async () => {
      const { data } = await discoverCatalogHelpers(filters);

      return {
        helpers: data.map((helper) => ({
          helperId: helper.helperId ?? '',
          version: helper.version ?? undefined,
          createdAt: helper.createdAt ?? undefined,
          manifest: helper.manifest ? (helper.manifest as unknown as HelperManifest) : undefined,
        })),
      };
    },
    staleTime: 60 * 1000,
  });
}
