'use client';

import useSWR from 'swr';
import { fetchMarketplaceHelpers, fetchMarketplaceHelper } from './data/catalog';
import type { MarketplaceHelper } from './types';

const MARKETPLACE_HELPERS_KEY = 'marketplace:helpers';

export function useMarketplaceHelpers() {
  return useSWR<MarketplaceHelper[]>(
    MARKETPLACE_HELPERS_KEY,
    () => fetchMarketplaceHelpers(),
    {
      revalidateOnFocus: false,
      shouldRetryOnError: false,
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
