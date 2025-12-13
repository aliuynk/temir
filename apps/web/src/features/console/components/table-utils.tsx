'use client';

/**
 * Shared table utility functions and components for consistent data display
 * across console table views.
 */

import type { RunStatus } from '@ac/api-client';
import { Badge, Button, DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from '@ac/ui';
import { AlertCircle, CheckCircle2, Clock, Copy, Download, ExternalLink, Loader2, MoreHorizontal, RefreshCw, XCircle } from 'lucide-react';
import * as React from 'react';
import { toast } from 'sonner';

// ============================================================================
// Formatting Utilities
// ============================================================================

/**
 * Format duration in milliseconds to human-readable string
 */
export function formatDuration(ms: number | undefined): string {
    if (!ms) return '-';
    if (ms < 1000) return `${ms}ms`;
    if (ms < 60000) return `${(ms / 1000).toFixed(1)}s`;
    return `${Math.floor(ms / 60000)}m ${Math.floor((ms % 60000) / 1000)}s`;
}

/**
 * Format minor currency amount to display string
 */
export function formatPrice(minor: number, currency: string = 'USD'): string {
    if (minor === 0) return 'Free';
    return new Intl.NumberFormat('en-US', {
        style: 'currency',
        currency,
        minimumFractionDigits: 2,
    }).format(minor / 100);
}

/**
 * Format date string to relative time (e.g., "5m ago", "2h ago")
 */
export function formatRelativeTime(dateString: string): string {
    const date = new Date(dateString);
    const now = new Date();
    const diffMs = now.getTime() - date.getTime();
    const diffSec = Math.floor(diffMs / 1000);
    const diffMin = Math.floor(diffSec / 60);
    const diffHour = Math.floor(diffMin / 60);
    const diffDay = Math.floor(diffHour / 24);

    if (diffSec < 60) return 'Just now';
    if (diffMin < 60) return `${diffMin}m ago`;
    if (diffHour < 24) return `${diffHour}h ago`;
    if (diffDay < 7) return `${diffDay}d ago`;

    return date.toLocaleDateString('en-US', {
        month: 'short',
        day: 'numeric',
        hour: 'numeric',
        minute: '2-digit',
    });
}

/**
 * Format date string to absolute date/time
 */
export function formatAbsoluteTime(dateString: string): string {
    return new Date(dateString).toLocaleDateString('en-US', {
        year: 'numeric',
        month: 'short',
        day: 'numeric',
        hour: 'numeric',
        minute: '2-digit',
    });
}

// ============================================================================
// Status Configuration
// ============================================================================

export const runStatusConfig: Record<RunStatus, {
    icon: React.ReactNode;
    variant: 'default' | 'secondary' | 'destructive' | 'outline';
    label: string;
    color: string;
}> = {
    pending: {
        icon: <Clock className="h-3 w-3" />,
        variant: 'secondary',
        label: 'Pending',
        color: 'text-muted-foreground',
    },
    running: {
        icon: <Loader2 className="h-3 w-3 animate-spin" />,
        variant: 'default',
        label: 'Running',
        color: 'text-blue-500',
    },
    succeeded: {
        icon: <CheckCircle2 className="h-3 w-3" />,
        variant: 'outline',
        label: 'Succeeded',
        color: 'text-emerald-500',
    },
    failed: {
        icon: <XCircle className="h-3 w-3" />,
        variant: 'destructive',
        label: 'Failed',
        color: 'text-red-500',
    },
    cancelled: {
        icon: <AlertCircle className="h-3 w-3" />,
        variant: 'secondary',
        label: 'Cancelled',
        color: 'text-muted-foreground',
    },
    refunded: {
        icon: <RefreshCw className="h-3 w-3" />,
        variant: 'secondary',
        label: 'Refunded',
        color: 'text-purple-500',
    },
};

// ============================================================================
// Components
// ============================================================================

interface RunStatusBadgeProps {
    status: RunStatus;
    showLabel?: boolean;
}

export function RunStatusBadge({ status, showLabel = true }: RunStatusBadgeProps) {
    const config = runStatusConfig[status] ?? runStatusConfig.pending;
    return (
        <Badge variant={config.variant} className="gap-1 font-medium">
            {config.icon}
            {showLabel && config.label}
        </Badge>
    );
}

interface RowActionsProps {
    runId: string;
    status: RunStatus;
    receiptId?: string;
    onView?: () => void;
    onRerun?: () => void;
    onCancel?: () => void;
}

export function RowActions({
    runId,
    status,
    receiptId,
    onView,
    onRerun,
    onCancel
}: RowActionsProps) {
    const handleCopyId = () => {
        navigator.clipboard.writeText(runId);
        toast.success('Run ID copied to clipboard');
    };

    return (
        <DropdownMenu>
            <DropdownMenuTrigger asChild>
                <Button variant="ghost" className="h-8 w-8 p-0">
                    <span className="sr-only">Open menu</span>
                    <MoreHorizontal className="h-4 w-4" />
                </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
                <DropdownMenuItem onClick={onView}>
                    <ExternalLink className="mr-2 h-4 w-4" />
                    View Details
                </DropdownMenuItem>
                <DropdownMenuItem onClick={handleCopyId}>
                    <Copy className="mr-2 h-4 w-4" />
                    Copy Run ID
                </DropdownMenuItem>
                {receiptId && (
                    <DropdownMenuItem>
                        <Download className="mr-2 h-4 w-4" />
                        Download Receipt
                    </DropdownMenuItem>
                )}
                <DropdownMenuSeparator />
                {status === 'succeeded' && onRerun && (
                    <DropdownMenuItem onClick={onRerun}>
                        Re-run with same inputs
                    </DropdownMenuItem>
                )}
                {(status === 'running' || status === 'pending') && onCancel && (
                    <DropdownMenuItem onClick={onCancel} className="text-destructive">
                        Cancel Run
                    </DropdownMenuItem>
                )}
            </DropdownMenuContent>
        </DropdownMenu>
    );
}

// ============================================================================
// Export Utilities
// ============================================================================

/**
 * Export table data to CSV format
 */
export function exportToCsv<T extends Record<string, unknown>>(
    data: T[],
    columns: { key: keyof T; header: string }[],
    filename: string
): void {
    const headers = columns.map(c => c.header).join(',');
    const rows = data.map(row =>
        columns.map(c => {
            const value = row[c.key];
            // Escape quotes and wrap in quotes if contains comma
            const str = String(value ?? '');
            return str.includes(',') || str.includes('"')
                ? `"${str.replace(/"/g, '""')}"`
                : str;
        }).join(',')
    ).join('\n');

    const csv = `${headers}\n${rows}`;
    downloadFile(csv, `${filename}.csv`, 'text/csv');
}

/**
 * Export table data to JSON format
 */
export function exportToJson<T>(data: T[], filename: string): void {
    const json = JSON.stringify(data, null, 2);
    downloadFile(json, `${filename}.json`, 'application/json');
}

function downloadFile(content: string, filename: string, mimeType: string): void {
    const blob = new Blob([content], { type: mimeType });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
    toast.success(`Exported ${filename}`);
}
