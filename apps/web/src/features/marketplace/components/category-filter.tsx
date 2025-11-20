import { FilterGroup } from '@ac/ui';
import type { Category } from '../types';

interface CategoryFilterProps {
    categories: Category[];
    selectedCategory: string;
    onSelectCategory: (id: string) => void;
}

export function CategoryFilter({
    categories,
    selectedCategory,
    onSelectCategory,
}: CategoryFilterProps) {
    return (
        <FilterGroup
            items={categories}
            selectedId={selectedCategory}
            onSelect={onSelectCategory}
        />
    );
}
