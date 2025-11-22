'use client';

import useSWR from 'swr';
import { fetchMarketplaceHelpers, fetchMarketplaceHelper } from './data/catalog';
import type { MarketplaceHelper } from './types';

const MARKETPLACE_HELPERS_KEY = 'marketplace:helpers';

import type { SWRConfiguration } from 'swr';

export function useMarketplaceHelpers(options?: SWRConfiguration) {
  return useSWR<MarketplaceHelper[]>(
    MARKETPLACE_HELPERS_KEY,
    () => fetchMarketplaceHelpers(),
    {
      revalidateOnFocus: false,
      shouldRetryOnError: false,
      ...options,
    },
  );
}

export function useMarketplaceHelper(id?: string) {
  return useSWR<MarketplaceHelper | undefined>(
    id ? [MARKETPLACE_HELPERS_KEY, id] : null,
    () => fetchMarketplaceHelper(id!),
    {
      revalidateOnFocus: false,
      shouldRetryOnError: false,
    },
  );
}
