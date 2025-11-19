import { Button, cn } from '@ac/ui';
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
        <div className="flex flex-wrap gap-2">
            {categories.map((category) => (
                <Button
                    key={category.id}
                    variant={selectedCategory === category.id ? 'default' : 'outline'}
                    size="sm"
                    onClick={() => onSelectCategory(category.id)}
                    className={cn(
                        'rounded-full',
                        selectedCategory === category.id
                            ? 'hover:bg-primary/90'
                            : 'hover:bg-muted hover:text-foreground'
                    )}
                >
                    {category.label}
                    <span className="ml-2 text-xs opacity-60">{category.count}</span>
                </Button>
            ))}
        </div>
    );
}
