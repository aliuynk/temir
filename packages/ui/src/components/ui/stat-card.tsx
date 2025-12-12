'use client';

import { cva } from 'class-variance-authority';
import { ArrowDownRight, ArrowUpRight, Minus } from 'lucide-react';
import * as React from 'react';
import { cn } from '../../utils';
import { Card, CardContent, CardHeader, CardTitle } from './card';
import { Skeleton } from './skeleton';

// ============================================================================
// Stat Card Variants
// ============================================================================

const trendVariants = cva(
    'flex items-center gap-0.5 text-xs font-medium',
    {
        variants: {
            trend: {
                up: 'text-emerald-600 dark:text-emerald-400',
                down: 'text-red-600 dark:text-red-400',
                neutral: 'text-muted-foreground',
            },
        },
        defaultVariants: {
            trend: 'neutral',
        },
    }
);

// ============================================================================
// Sparkline Component (simple SVG implementation)
// ============================================================================

interface SparklineProps {
    data: number[];
    width?: number;
    height?: number;
    color?: string;
    className?: string;
}

function Sparkline({
    data,
    width = 80,
    height = 24,
    color = 'currentColor',
    className
}: SparklineProps) {
    if (!data || data.length < 2) return null;

    const min = Math.min(...data);
    const max = Math.max(...data);
    const range = max - min || 1;

    const points = data.map((value, index) => {
        const x = (index / (data.length - 1)) * width;
        const y = height - ((value - min) / range) * height;
        return `${x},${y}`;
    }).join(' ');

    // Create gradient fill area
    const areaPoints = `0,${height} ${points} ${width},${height}`;

    return (
        <svg
            width={width}
            height={height}
            viewBox={`0 0 ${width} ${height}`}
            className={cn('overflow-visible', className)}
        >
            {/* Gradient fill */}
            <defs>
                <linearGradient id="sparkline-gradient" x1="0%" y1="0%" x2="0%" y2="100%">
                    <stop offset="0%" stopColor={color} stopOpacity="0.3" />
                    <stop offset="100%" stopColor={color} stopOpacity="0" />
                </linearGradient>
            </defs>
            <polygon
                points={areaPoints}
                fill="url(#sparkline-gradient)"
            />
            {/* Line */}
            <polyline
                points={points}
                fill="none"
                stroke={color}
                strokeWidth="1.5"
                strokeLinecap="round"
                strokeLinejoin="round"
            />
        </svg>
    );
}

// ============================================================================
// Stat Card Component
// ============================================================================

interface StatCardProps extends React.HTMLAttributes<HTMLDivElement> {
    /** Card title displayed at top */
    title: string;
    /** Main value to display */
    value: string | number;
    /** Percentage change from previous period */
    change?: number;
    /** Label for the change indicator */
    changeLabel?: string;
    /** Icon to display in header */
    icon?: React.ReactNode;
    /** Explicit trend direction (auto-detected from change if not provided) */
    trend?: 'up' | 'down' | 'neutral';
    /** Data points for sparkline visualization */
    sparklineData?: number[];
    /** Show loading skeleton */
    loading?: boolean;
    /** Additional description below value */
    description?: string;
}

function StatCard({
    title,
    value,
    change,
    changeLabel = 'from last period',
    icon,
    trend,
    sparklineData,
    loading = false,
    description,
    className,
    ...props
}: StatCardProps) {
    // Auto-detect trend from change value
    const effectiveTrend = trend ?? (change !== undefined
        ? change > 0 ? 'up' : change < 0 ? 'down' : 'neutral'
        : 'neutral');

    const TrendIcon = effectiveTrend === 'up'
        ? ArrowUpRight
        : effectiveTrend === 'down'
            ? ArrowDownRight
            : Minus;

    if (loading) {
        return (
            <Card className={cn('relative overflow-hidden', className)} {...props}>
                <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
                    <Skeleton className="h-4 w-24" shimmer />
                    <Skeleton className="h-4 w-4 rounded" shimmer />
                </CardHeader>
                <CardContent>
                    <Skeleton className="h-8 w-28 mb-2" shimmer />
                    <Skeleton className="h-3 w-32" shimmer />
                </CardContent>
            </Card>
        );
    }

    return (
        <Card
            className={cn(
                'relative overflow-hidden transition-all duration-200',
                'hover:shadow-md hover:border-primary/20',
                className
            )}
            {...props}
        >
            <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
                <CardTitle className="text-sm font-medium text-muted-foreground">
                    {title}
                </CardTitle>
                {icon && (
                    <div className="h-4 w-4 text-muted-foreground">
                        {icon}
                    </div>
                )}
            </CardHeader>
            <CardContent>
                <div className="flex items-end justify-between gap-2">
                    <div className="space-y-1">
                        <div className="text-2xl font-bold tracking-tight">
                            {value}
                        </div>

                        {change !== undefined && (
                            <div className={cn(trendVariants({ trend: effectiveTrend }))}>
                                <TrendIcon className="h-3 w-3" />
                                <span>
                                    {change > 0 ? '+' : ''}{change.toFixed(1)}%
                                </span>
                                <span className="text-muted-foreground font-normal ml-1">
                                    {changeLabel}
                                </span>
                            </div>
                        )}

                        {description && !change && (
                            <p className="text-xs text-muted-foreground">
                                {description}
                            </p>
                        )}
                    </div>

                    {sparklineData && sparklineData.length > 1 && (
                        <div className="flex-shrink-0 opacity-75">
                            <Sparkline
                                data={sparklineData}
                                color={effectiveTrend === 'up'
                                    ? 'hsl(var(--success))'
                                    : effectiveTrend === 'down'
                                        ? 'hsl(var(--destructive))'
                                        : 'hsl(var(--muted-foreground))'
                                }
                            />
                        </div>
                    )}
                </div>
            </CardContent>
        </Card>
    );
}

// ============================================================================
// Stat Card Grid Component
// ============================================================================

interface StatCardGridProps extends React.HTMLAttributes<HTMLDivElement> {
    children: React.ReactNode;
    /** Number of columns on different breakpoints */
    columns?: {
        default?: number;
        sm?: number;
        md?: number;
        lg?: number;
    };
}

function StatCardGrid({
    children,
    columns = { default: 1, sm: 2, md: 2, lg: 4 },
    className,
    ...props
}: StatCardGridProps) {
    const gridCols = cn(
        'grid gap-4',
        columns.default === 1 && 'grid-cols-1',
        columns.default === 2 && 'grid-cols-2',
        columns.sm === 2 && 'sm:grid-cols-2',
        columns.md === 2 && 'md:grid-cols-2',
        columns.md === 3 && 'md:grid-cols-3',
        columns.lg === 3 && 'lg:grid-cols-3',
        columns.lg === 4 && 'lg:grid-cols-4',
    );

    return (
        <div className={cn(gridCols, className)} {...props}>
            {children}
        </div>
    );
}

export { Sparkline, StatCard, StatCardGrid };
export type { SparklineProps, StatCardGridProps, StatCardProps };

