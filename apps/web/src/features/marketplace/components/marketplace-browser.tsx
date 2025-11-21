'use client';

import { Button, Input } from '@ac/ui';
import { Search } from 'lucide-react';
import { useMemo, useState } from 'react';
import type { Category, MarketplaceHelper } from '../types';
import { CategoryFilter } from './category-filter';
import { HelperCard } from './helper-card';

interface MarketplaceBrowserProps {
  helpers: MarketplaceHelper[];
  categories: Category[];
}

export default function MarketplaceBrowser({ helpers, categories }: MarketplaceBrowserProps) {
  const [selectedCategory, setSelectedCategory] = useState('all');
  const [searchQuery, setSearchQuery] = useState('');

  const filteredHelpers = useMemo(() => {
    return helpers.filter((helper) => {
      const matchesCategory =
        selectedCategory === 'all' || helper.categories.includes(selectedCategory);
      const matchesSearch =
        helper.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
        helper.description.toLowerCase().includes(searchQuery.toLowerCase());
      return matchesCategory && matchesSearch;
    });
  }, [helpers, searchQuery, selectedCategory]);

  return (
    <div className="flex flex-col gap-8">
      <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
        <div className="relative w-full md:max-w-sm">
          <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
          <Input
            type="search"
            placeholder="Search helpers..."
            className="w-full pl-9"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
          />
        </div>
        <CategoryFilter
          categories={categories}
          selectedCategory={selectedCategory}
          onSelectCategory={setSelectedCategory}
        />
      </div>

      {filteredHelpers.length > 0 ? (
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
  );
}
