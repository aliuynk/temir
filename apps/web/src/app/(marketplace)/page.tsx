'use client';

import { Button, Input } from '@ac/ui';
import { ArrowRight, Search } from 'lucide-react';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { CategoryFilter } from '../../features/marketplace/components/category-filter';
import { HelperCard } from '../../features/marketplace/components/helper-card';
import { getMarketplaceHelpers, mockCategories } from '../../features/marketplace/data/mock-marketplace';
import type { MarketplaceHelper } from '../../features/marketplace/types';

export default function MarketplacePage() {
  const [helpers, setHelpers] = useState<MarketplaceHelper[]>([]);
  const [selectedCategory, setSelectedCategory] = useState('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [isLoading, setIsLoading] = useState(true);

  useEffect(() => {
    const fetchData = async () => {
      setIsLoading(true);
      try {
        const data = await getMarketplaceHelpers();
        setHelpers(data);
      } catch (error) {
        console.error('Failed to fetch helpers:', error);
      } finally {
        setIsLoading(false);
      }
    };
    fetchData();
  }, []);

  const filteredHelpers = helpers.filter((helper) => {
    const matchesCategory =
      selectedCategory === 'all' || helper.categories.includes(selectedCategory);
    const matchesSearch =
      helper.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
      helper.description.toLowerCase().includes(searchQuery.toLowerCase());
    return matchesCategory && matchesSearch;
  });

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
          <div className="flex w-full max-w-sm items-center space-x-2">
            <div className="relative w-full">
              <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
              <Input
                type="search"
                placeholder="Search helpers..."
                className="w-full bg-background pl-9"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
              />
            </div>
          </div>
          <div className="space-x-4">
            <Button size="lg" asChild>
              <Link href="/console">
                Start Building <ArrowRight className="ml-2 h-4 w-4" />
              </Link>
            </Button>
          </div>
        </div>
      </section>

      {/* Marketplace Content */}
      <section className="container py-8 md:py-12 lg:py-16">
        <div className="flex flex-col gap-8">
          <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
            <h2 className="text-2xl font-bold tracking-tight">Featured Helpers</h2>
            <CategoryFilter
              categories={mockCategories}
              selectedCategory={selectedCategory}
              onSelectCategory={setSelectedCategory}
            />
          </div>

          {isLoading ? (
            <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
              {[...Array(4)].map((_, i) => (
                <div key={i} className="h-[300px] rounded-xl border bg-muted/20 animate-pulse" />
              ))}
            </div>
          ) : filteredHelpers.length > 0 ? (
            <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
              {filteredHelpers.map((helper) => (
                <HelperCard key={helper.id} helper={helper} />
              ))}
            </div>
          ) : (
            <div className="flex h-[200px] flex-col items-center justify-center rounded-xl border border-dashed text-center">
              <h3 className="text-lg font-medium">No helpers found</h3>
              <p className="text-sm text-muted-foreground">
                Try adjusting your search or category filter.
              </p>
              <Button
                variant="link"
                onClick={() => {
                  setSelectedCategory('all');
                  setSearchQuery('');
                }}
                className="mt-2"
              >
                Clear filters
              </Button>
            </div>
          )}
        </div>
      </section>
    </div>
  );
}
