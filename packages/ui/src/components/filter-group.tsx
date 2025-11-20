'use client';

import { cn } from '../utils';
import { Button } from './ui/button';

export interface FilterItem {
    id: string;
    label: string;
    count?: number;
}

interface FilterGroupProps {
    items: FilterItem[];
    selectedId: string;
    onSelect: (id: string) => void;
    className?: string;
}

export function FilterGroup({ items, selectedId, onSelect, className }: FilterGroupProps) {
    return (
        <div className={cn("flex flex-wrap gap-2", className)}>
            {items.map((item) => (
                <Button
                    key={item.id}
                    variant={selectedId === item.id ? 'default' : 'outline'}
                    size="sm"
                    onClick={() => onSelect(item.id)}
                    className={cn(
                        'rounded-full',
                        selectedId === item.id
                            ? 'hover:bg-primary/90'
                            : 'hover:bg-muted hover:text-foreground'
                    )}
                >
                    {item.label}
                    {item.count !== undefined && (
                        <span className="ml-2 text-xs opacity-60">{item.count}</span>
                    )}
                </Button>
            ))}
        </div>
    );
}
