'use client';

import { AlertCircle, Loader2, RefreshCw } from 'lucide-react';
import * as React from 'react';
import { cn } from '../../utils';
import { Button } from './button';
import { Skeleton } from './skeleton';

// ============================================================================
// Page Loading Skeleton
// ============================================================================

interface PageSkeletonProps extends React.HTMLAttributes<HTMLDivElement> {
    /** Layout variant */
    variant?: 'dashboard' | 'list' | 'detail' | 'form';
    /** Show shimmer animation */
    shimmer?: boolean;
}

function PageSkeleton({
    variant = 'dashboard',
    shimmer = true,
    className,
    ...props
}: PageSkeletonProps) {
    const skeletonClass = shimmer ? 'animate-shimmer' : '';

    if (variant === 'dashboard') {
        return (
            <div className={cn('space-y-8', className)} {...props}>
                {/* Header */}
                <div className="flex items-center justify-between">
                    <div className="space-y-2">
                        <Skeleton className={cn('h-8 w-48', skeletonClass)} />
                        <Skeleton className={cn('h-4 w-64', skeletonClass)} />
                    </div>
                    <Skeleton className={cn('h-10 w-24', skeletonClass)} />
                </div>

                {/* Stats Grid */}
                <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-4">
                    {Array.from({ length: 4 }).map((_, i) => (
                        <div key={i} className="rounded-lg border p-6 space-y-3">
                            <Skeleton className={cn('h-4 w-20', skeletonClass)} />
                            <Skeleton className={cn('h-8 w-28', skeletonClass)} />
                            <Skeleton className={cn('h-3 w-32', skeletonClass)} />
                        </div>
                    ))}
                </div>

                {/* Content */}
                <div className="grid gap-6 lg:grid-cols-7">
                    <div className="lg:col-span-4 rounded-lg border p-6 space-y-4">
                        <Skeleton className={cn('h-5 w-32', skeletonClass)} />
                        <Skeleton className={cn('h-[200px] w-full', skeletonClass)} />
                    </div>
                    <div className="lg:col-span-3 rounded-lg border p-6 space-y-4">
                        <Skeleton className={cn('h-5 w-24', skeletonClass)} />
                        {Array.from({ length: 4 }).map((_, i) => (
                            <div key={i} className="flex items-center gap-3">
                                <Skeleton className={cn('h-10 w-10 rounded-lg', skeletonClass)} />
                                <div className="flex-1 space-y-1.5">
                                    <Skeleton className={cn('h-4 w-24', skeletonClass)} />
                                    <Skeleton className={cn('h-3 w-36', skeletonClass)} />
                                </div>
                            </div>
                        ))}
                    </div>
                </div>
            </div>
        );
    }

    if (variant === 'list') {
        return (
            <div className={cn('space-y-6', className)} {...props}>
                {/* Header */}
                <div className="flex items-center justify-between">
                    <Skeleton className={cn('h-8 w-32', skeletonClass)} />
                    <div className="flex gap-2">
                        <Skeleton className={cn('h-10 w-28', skeletonClass)} />
                        <Skeleton className={cn('h-10 w-10', skeletonClass)} />
                    </div>
                </div>

                {/* Filters */}
                <div className="flex gap-4">
                    <Skeleton className={cn('h-10 w-64', skeletonClass)} />
                    <Skeleton className={cn('h-10 w-32', skeletonClass)} />
                </div>

                {/* Table */}
                <div className="rounded-lg border">
                    <div className="p-4 space-y-3">
                        {Array.from({ length: 8 }).map((_, i) => (
                            <div key={i} className="flex items-center gap-4">
                                <Skeleton className={cn('h-4 w-24', skeletonClass)} />
                                <Skeleton className={cn('h-4 w-32', skeletonClass)} />
                                <Skeleton className={cn('h-6 w-20', skeletonClass)} />
                                <Skeleton className={cn('h-4 w-16 ml-auto', skeletonClass)} />
                            </div>
                        ))}
                    </div>
                </div>
            </div>
        );
    }

    if (variant === 'detail') {
        return (
            <div className={cn('space-y-6', className)} {...props}>
                {/* Breadcrumb + Back */}
                <Skeleton className={cn('h-4 w-48', skeletonClass)} />

                {/* Header */}
                <div className="flex items-start justify-between">
                    <div className="space-y-2">
                        <Skeleton className={cn('h-8 w-56', skeletonClass)} />
                        <div className="flex gap-2">
                            <Skeleton className={cn('h-6 w-20', skeletonClass)} />
                            <Skeleton className={cn('h-6 w-24', skeletonClass)} />
                        </div>
                    </div>
                    <div className="flex gap-2">
                        <Skeleton className={cn('h-10 w-24', skeletonClass)} />
                        <Skeleton className={cn('h-10 w-10', skeletonClass)} />
                    </div>
                </div>

                {/* Content Cards */}
                <div className="grid gap-6 lg:grid-cols-3">
                    <div className="lg:col-span-2 space-y-6">
                        <div className="rounded-lg border p-6 space-y-4">
                            <Skeleton className={cn('h-5 w-28', skeletonClass)} />
                            <Skeleton className={cn('h-[150px] w-full', skeletonClass)} />
                        </div>
                    </div>
                    <div className="space-y-6">
                        <div className="rounded-lg border p-6 space-y-4">
                            <Skeleton className={cn('h-5 w-20', skeletonClass)} />
                            {Array.from({ length: 5 }).map((_, i) => (
                                <div key={i} className="flex justify-between">
                                    <Skeleton className={cn('h-4 w-16', skeletonClass)} />
                                    <Skeleton className={cn('h-4 w-24', skeletonClass)} />
                                </div>
                            ))}
                        </div>
                    </div>
                </div>
            </div>
        );
    }

    // Form variant
    return (
        <div className={cn('space-y-8 max-w-2xl', className)} {...props}>
            {/* Header */}
            <div className="space-y-2">
                <Skeleton className={cn('h-8 w-48', skeletonClass)} />
                <Skeleton className={cn('h-4 w-80', skeletonClass)} />
            </div>

            {/* Form Fields */}
            <div className="space-y-6">
                {Array.from({ length: 4 }).map((_, i) => (
                    <div key={i} className="space-y-2">
                        <Skeleton className={cn('h-4 w-24', skeletonClass)} />
                        <Skeleton className={cn('h-10 w-full', skeletonClass)} />
                    </div>
                ))}
            </div>

            {/* Actions */}
            <div className="flex gap-4 pt-4">
                <Skeleton className={cn('h-10 w-24', skeletonClass)} />
                <Skeleton className={cn('h-10 w-20', skeletonClass)} />
            </div>
        </div>
    );
}

// ============================================================================
// Section Loading
// ============================================================================

interface SectionLoadingProps extends React.HTMLAttributes<HTMLDivElement> {
    /** Loading text */
    text?: string;
    /** Size variant */
    size?: 'sm' | 'md' | 'lg';
}

function SectionLoading({
    text = 'Loading...',
    size = 'md',
    className,
    ...props
}: SectionLoadingProps) {
    const sizeClasses = {
        sm: 'py-8',
        md: 'py-16',
        lg: 'py-24',
    };

    const spinnerSizes = {
        sm: 'h-4 w-4',
        md: 'h-6 w-6',
        lg: 'h-8 w-8',
    };

    return (
        <div
            className={cn(
                'flex flex-col items-center justify-center gap-3',
                sizeClasses[size],
                className
            )}
            {...props}
        >
            <Loader2 className={cn('animate-spin text-muted-foreground', spinnerSizes[size])} />
            <p className="text-sm text-muted-foreground">{text}</p>
        </div>
    );
}

// ============================================================================
// Content Overlay (renamed to avoid conflict with spinner.tsx LoadingOverlay)
// ============================================================================

interface ContentOverlayProps extends React.HTMLAttributes<HTMLDivElement> {
    /** Whether the overlay is visible */
    visible?: boolean;
    /** Loading text */
    text?: string;
    /** Blur the background content */
    blur?: boolean;
}

function ContentOverlay({
    visible = true,
    text,
    blur = true,
    className,
    children,
    ...props
}: ContentOverlayProps) {
    if (!visible) return <>{children}</>;

    return (
        <div className={cn('relative', className)} {...props}>
            {children}
            <div
                className={cn(
                    'absolute inset-0 flex flex-col items-center justify-center gap-3 z-50',
                    'bg-background/80',
                    blur && 'backdrop-blur-sm'
                )}
            >
                <Loader2 className="h-6 w-6 animate-spin text-primary" />
                {text && <p className="text-sm text-muted-foreground">{text}</p>}
            </div>
        </div>
    );
}

// ============================================================================
// Error State with Retry
// ============================================================================

interface ErrorStateProps extends React.HTMLAttributes<HTMLDivElement> {
    /** Error title */
    title?: string;
    /** Error message */
    message?: string;
    /** Retry callback */
    onRetry?: () => void;
    /** Size variant */
    size?: 'sm' | 'md' | 'lg';
}

function ErrorState({
    title = 'Something went wrong',
    message = 'An error occurred while loading this content.',
    onRetry,
    size = 'md',
    className,
    ...props
}: ErrorStateProps) {
    const sizeClasses = {
        sm: 'py-6',
        md: 'py-12',
        lg: 'py-20',
    };

    const iconSizes = {
        sm: 'h-8 w-8',
        md: 'h-12 w-12',
        lg: 'h-16 w-16',
    };

    return (
        <div
            className={cn(
                'flex flex-col items-center justify-center text-center',
                sizeClasses[size],
                className
            )}
            {...props}
        >
            <div className="flex h-16 w-16 items-center justify-center rounded-full bg-destructive/10 mb-4">
                <AlertCircle className={cn('text-destructive', iconSizes[size])} />
            </div>
            <h3 className="text-lg font-semibold">{title}</h3>
            <p className="mt-1 text-sm text-muted-foreground max-w-md">{message}</p>
            {onRetry && (
                <Button variant="outline" className="mt-4" onClick={onRetry}>
                    <RefreshCw className="mr-2 h-4 w-4" />
                    Try Again
                </Button>
            )}
        </div>
    );
}

export { ContentOverlay, ErrorState, PageSkeleton, SectionLoading };
export type { ContentOverlayProps, ErrorStateProps, PageSkeletonProps, SectionLoadingProps };

