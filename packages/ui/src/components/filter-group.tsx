'use client';

import { cn } from '../utils';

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

import { LayoutGroup, motion } from 'framer-motion';

export function FilterGroup({ items, selectedId, onSelect, className }: FilterGroupProps) {
    return (
        <div className={cn("flex flex-wrap gap-2", className)}>
            <LayoutGroup>
                {items.map((item) => {
                    const isSelected = selectedId === item.id;
                    return (
                        <button
                            key={item.id}
                            onClick={() => onSelect(item.id)}
                            className={cn(
                                "relative rounded-full px-3 py-1.5 text-sm font-medium transition-colors outline-none focus-visible:ring-2 focus-visible:ring-ring",
                                isSelected ? "text-primary-foreground" : "text-muted-foreground hover:text-foreground hover:bg-muted/50"
                            )}
                        >
                            {isSelected && (
                                <motion.div
                                    layoutId="activeFilter"
                                    className="absolute inset-0 bg-primary rounded-full"
                                    transition={{ type: "spring", bounce: 0.2, duration: 0.6 }}
                                />
                            )}
                            <span className="relative z-10 flex items-center gap-2">
                                {item.label}
                                {item.count !== undefined && (
                                    <span className="opacity-60">{item.count}</span>
                                )}
                            </span>
                        </button>
                    );
                })}
            </LayoutGroup>
        </div>
    );
}
