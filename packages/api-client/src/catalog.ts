import type { CatalogHelper } from './generated/model';
import { customFetch } from './custom-fetch';

export interface CatalogDiscoveryFilters {
  modelType?: string;
  inputType?: string;
  outputType?: string;
  interactionMode?: string;
  supportsStreaming?: boolean;
  supportsInteraction?: boolean;
  provider?: string;
  surface?: string;
  q?: string;
  limit?: number;
}

export type DiscoverCatalogHelpersResponse = {
  data: CatalogHelper[];
  status: 200;
  headers: Headers;
};

export const getDiscoverCatalogHelpersUrl = (filters?: CatalogDiscoveryFilters) => {
  const params = new URLSearchParams();

  Object.entries(filters ?? {}).forEach(([key, value]) => {
    if (value === undefined || value === null || value === '') {
      return;
    }
    params.append(key, String(value));
  });

  const query = params.toString();
  return query.length > 0 ? `/v1/catalog/helpers?${query}` : '/v1/catalog/helpers';
};

export const discoverCatalogHelpers = async (
  filters?: CatalogDiscoveryFilters,
  options?: RequestInit,
): Promise<DiscoverCatalogHelpersResponse> => {
  return customFetch<DiscoverCatalogHelpersResponse>(getDiscoverCatalogHelpersUrl(filters), {
    ...options,
    method: 'GET',
  });
};
