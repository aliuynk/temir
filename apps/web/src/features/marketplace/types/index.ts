import type { HelperManifest } from '@ac/types';

export interface MarketplaceHelper {
    id: string;
    version: string;
    name: string;
    description: string;
    manifest: HelperManifest;
    owner: string;
    price: {
        amount: number;
        currency: string;
        model: 'per_run' | 'subscription' | 'free';
    };
    categories: string[];
    stats: {
        runs: number;
        rating: number;
    };
    createdAt: string;
    updatedAt: string;
}

export type Category = {
    id: string;
    label: string;
    count: number;
};
