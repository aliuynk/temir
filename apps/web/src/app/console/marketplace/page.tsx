import MarketplaceBrowser from '@/features/marketplace/components/marketplace-browser';
import { buildCategories, fetchMarketplaceHelpers } from '@/features/marketplace/data/catalog';

export const dynamic = 'force-dynamic';

export default async function ConsoleMarketplacePage() {
  const helpers = await fetchMarketplaceHelpers();
  const categories = buildCategories(helpers);

  return (
    <div className="space-y-6">
      <div className="space-y-2">
        <h2 className="text-2xl font-bold tracking-tight">Marketplace</h2>
        <p className="text-muted-foreground">Discover and install helpers for your workspace.</p>
      </div>
      <MarketplaceBrowser
        initialHelpers={helpers}
        categories={categories}
        helperDetailsBasePath="/console/marketplace"
      />
    </div>
  );
}
