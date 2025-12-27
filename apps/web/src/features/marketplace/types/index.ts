import type { HelperManifest } from '@temir/types';

export interface MarketplaceHelper {
  id: string;
  version: string;
  name: string;
  description: string;
  manifest: HelperManifest;
  categories: string[];
  createdAt: string;
  updatedAt: string;
}

export type Category = {
  id: string;
  label: string;
  count: number;
};
