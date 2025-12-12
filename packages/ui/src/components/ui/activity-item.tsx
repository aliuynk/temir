'use client';

import { cva } from 'class-variance-authority';
import { AlertCircle, CheckCircle2, Clock, Loader2, XCircle } from 'lucide-react';
import * as React from 'react';
import { cn } from '../../utils';

// ============================================================================
// Activity Item Variants
// ============================================================================

const activityStatusVariants = cva(
    'flex items-center justify-center rounded-full',
    {
        variants: {
            status: {
                success: 'bg-emerald-100 text-emerald-600 dark:bg-emerald-900/30 dark:text-emerald-400',
                error: 'bg-red-100 text-red-600 dark:bg-red-900/30 dark:text-red-400',
                pending: 'bg-amber-100 text-amber-600 dark:bg-amber-900/30 dark:text-amber-400',
                running: 'bg-blue-100 text-blue-600 dark:bg-blue-900/30 dark:text-blue-400',
                neutral: 'bg-muted text-muted-foreground',
            },
            size: {
                sm: 'h-6 w-6',
                md: 'h-8 w-8',
                lg: 'h-10 w-10',
            },
        },
        defaultVariants: {
            status: 'neutral',
            size: 'md',
        },
    }
);

// ============================================================================
// Status Icons
// ============================================================================

const statusIcons = {
    success: CheckCircle2,
    error: XCircle,
    pending: Clock,
    running: Loader2,
    neutral: AlertCircle,
} as const;

// ============================================================================
// Activity Item Component
// ============================================================================

interface ActivityItemProps extends React.HTMLAttributes<HTMLDivElement> {
    /** Custom icon (overrides status icon) */
    icon?: React.ReactNode;
    /** Activity title */
    title: string;
    /** Optional description */
    description?: string;
    /** Timestamp or relative time */
    timestamp: string;
    /** Status determines icon and color */
    status?: 'success' | 'error' | 'pending' | 'running' | 'neutral';
    /** Enable pulse animation for running status */
    animated?: boolean;
    /** Size variant for the status indicator */
    size?: 'sm' | 'md' | 'lg';
    /** Optional action button */
    action?: React.ReactNode;
    /** Show connector line to next item */
    showConnector?: boolean;
    /** Optional metadata displayed in a badge */
    metadata?: string;
}

function ActivityItem({
    icon,
    title,
    description,
    timestamp,
    status = 'neutral',
    animated = true,
    size = 'md',
    action,
    showConnector = false,
    metadata,
    className,
    ...props
}: ActivityItemProps) {
    const StatusIcon = statusIcons[status];
    const isRunning = status === 'running' && animated;

    return (
        <div
            className={cn(
                'relative flex gap-3 pb-4',
                showConnector && 'before:absolute before:left-4 before:top-10 before:bottom-0 before:w-px before:bg-border',
                className
            )}
            {...props}
        >
            {/* Status Indicator */}
            <div
                className={cn(
                    activityStatusVariants({ status, size }),
                    'relative flex-shrink-0',
                    isRunning && 'after:absolute after:inset-0 after:rounded-full after:animate-ping after:bg-current after:opacity-30'
                )}
            >
                {icon || (
                    <StatusIcon
                        className={cn(
                            'relative z-10',
                            size === 'sm' && 'h-3 w-3',
                            size === 'md' && 'h-4 w-4',
                            size === 'lg' && 'h-5 w-5',
                            isRunning && 'animate-spin'
                        )}
                    />
                )}
            </div>

            {/* Content */}
            <div className="flex-1 min-w-0 pt-0.5">
                <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0 flex-1">
                        <p className="text-sm font-medium leading-none truncate">
                            {title}
                        </p>
                        {description && (
                            <p className="mt-1 text-sm text-muted-foreground line-clamp-2">
                                {description}
                            </p>
                        )}
                    </div>

                    <div className="flex items-center gap-2 flex-shrink-0">
                        {metadata && (
                            <span className="text-xs font-medium px-1.5 py-0.5 rounded bg-muted text-muted-foreground">
                                {metadata}
                            </span>
                        )}
                        <span className="text-xs text-muted-foreground whitespace-nowrap">
                            {timestamp}
                        </span>
                    </div>
                </div>

                {action && (
                    <div className="mt-2">
                        {action}
                    </div>
                )}
            </div>
        </div>
    );
}

// ============================================================================
// Activity Feed Component
// ============================================================================

interface ActivityFeedProps extends React.HTMLAttributes<HTMLDivElement> {
    children: React.ReactNode;
    /** Show connector lines between items */
    showConnectors?: boolean;
    /** Maximum height before scrolling */
    maxHeight?: string;
}

function ActivityFeed({
    children,
    showConnectors = true,
    maxHeight,
    className,
    ...props
}: ActivityFeedProps) {
    // Clone children to add showConnector prop
    const items = React.Children.toArray(children);

    return (
        <div
            className={cn('space-y-0', className)}
            style={{ maxHeight, overflowY: maxHeight ? 'auto' : undefined }}
            {...props}
        >
            {items.map((child, index) => {
                if (React.isValidElement<ActivityItemProps>(child)) {
                    return React.cloneElement(child, {
                        showConnector: showConnectors && index < items.length - 1,
                    });
                }
                return child;
            })}
        </div>
    );
}

// ============================================================================
// Activity Skeleton
// ============================================================================

interface ActivitySkeletonProps extends React.HTMLAttributes<HTMLDivElement> {
    /** Number of skeleton items to show */
    count?: number;
    /** Show shimmer animation */
    shimmer?: boolean;
}

function ActivitySkeleton({
    count = 3,
    shimmer = true,
    className,
    ...props
}: ActivitySkeletonProps) {
    return (
        <div className={cn('space-y-4', className)} {...props}>
            {Array.from({ length: count }).map((_, i) => (
                <div key={i} className="flex gap-3">
                    <div
                        className={cn(
                            'h-8 w-8 rounded-full bg-muted flex-shrink-0',
                            shimmer && 'animate-shimmer'
                        )}
                    />
                    <div className="flex-1 space-y-2 pt-1">
                        <div
                            className={cn(
                                'h-4 w-3/4 rounded bg-muted',
                                shimmer && 'animate-shimmer'
                            )}
                        />
                        <div
                            className={cn(
                                'h-3 w-1/2 rounded bg-muted',
                                shimmer && 'animate-shimmer'
                            )}
                        />
                    </div>
                </div>
            ))}
        </div>
    );
}

export { ActivityFeed, ActivityItem, ActivitySkeleton };
export type { ActivityFeedProps, ActivityItemProps, ActivitySkeletonProps };

