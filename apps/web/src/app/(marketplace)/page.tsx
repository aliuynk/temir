import { Button } from '@temir/ui';
import { ArrowRight } from 'lucide-react';
import Link from 'next/link';

import MarketplaceBrowser from '../../features/marketplace/components/marketplace-browser';
import { buildCategories, fetchMarketplaceHelpers } from '../../features/marketplace/data/catalog';
import { getConsoleEntryHref } from '../../lib/console-origin';

export default async function MarketplacePage() {
  const helpers = await fetchMarketplaceHelpers();
  const categories = buildCategories(helpers);
  const consoleEntryHref = getConsoleEntryHref();

  return (
    <div className="flex flex-col min-h-screen">
      {/* Hero Section */}
      <section className="border-b bg-muted/40 pb-8 pt-6 md:pb-12 md:pt-10 lg:py-20">
        <div className="container flex max-w-[64rem] flex-col items-center gap-4 text-center">
          <h1 className="font-heading text-3xl sm:text-5xl md:text-6xl lg:text-7xl font-bold tracking-tight">
            The App Store for <span className="text-primary">AI Helpers</span>
          </h1>
          <p className="max-w-[42rem] leading-normal text-muted-foreground sm:text-xl sm:leading-8">
            Discover, run, and build AI helpers that work across Slack, Notion, and the Web.
            Trustworthy, verifiable, and monetized.
          </p>
          <div className="space-x-4">
            <Button size="lg" asChild>
              <Link href={consoleEntryHref}>
                Start Building <ArrowRight className="ml-2 h-4 w-4" />
              </Link>
            </Button>
          </div>
        </div>
      </section>

      {/* Marketplace Content */}
      <section className="container py-8 md:py-12 lg:py-16">
        <MarketplaceBrowser initialHelpers={helpers} categories={categories} />
      </section>
    </div>
  );
}
