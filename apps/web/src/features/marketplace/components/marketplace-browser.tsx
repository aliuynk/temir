'use client';

import { Button, Input } from '@temir/ui';
import { AnimatePresence, motion } from 'framer-motion';
import { Search } from 'lucide-react';
import { useMemo, useState } from 'react';

import { useMarketplaceHelpers } from '../hooks';
import type { Category, MarketplaceHelper } from '../types';
import { CategoryFilter } from './category-filter';
import { HelperCard } from './helper-card';

interface MarketplaceBrowserProps {
  initialHelpers: MarketplaceHelper[];
  categories: Category[];
  helperDetailsBasePath?: string;
}

export default function MarketplaceBrowser({
  initialHelpers,
  categories,
  helperDetailsBasePath,
}: MarketplaceBrowserProps) {
  const { data: helpers = [] } = useMarketplaceHelpers({
    fallbackData: initialHelpers,
  });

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
        <motion.div layout className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
          <AnimatePresence mode="popLayout">
            {filteredHelpers.map((helper) => (
              <motion.div
                key={helper.id}
                layout
                initial={{ opacity: 0, scale: 0.9 }}
                animate={{ opacity: 1, scale: 1 }}
                exit={{ opacity: 0, scale: 0.9 }}
                transition={{ duration: 0.2 }}
              >
                <HelperCard helper={helper} detailsBasePath={helperDetailsBasePath} />
              </motion.div>
            ))}
          </AnimatePresence>
        </motion.div>
      ) : (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          className="flex h-[200px] flex-col items-center justify-center rounded-xl border border-dashed text-center"
        >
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
        </motion.div>
      )}
    </div>
  );
}
