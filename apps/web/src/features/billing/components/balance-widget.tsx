'use client';

import { Button, cn } from '@ac/ui';
import { AlertCircle, Plus, Wallet } from 'lucide-react';

import { useCreditsBalance } from '@/features/console/hooks/use-credits';
import { formatCredits } from '@/features/billing/utils';
import { CreditsTopUpDialog } from './credits-topup-dialog';

// ============================================================================
// Types
// ============================================================================

interface BalanceWidgetProps {
  variant?: 'sidebar' | 'compact' | 'full';
  showAddButton?: boolean;
  className?: string;
}

// ============================================================================
// Sidebar Variant
// ============================================================================

function SidebarBalance() {
  const { data: balance, isLoading, error } = useCreditsBalance({
    refetchInterval: 30000,
  });

  if (isLoading) {
    return (
      <div className="px-3 py-2">
        <div className="h-4 w-24 bg-muted animate-pulse rounded" />
      </div>
    );
  }

  if (error || !balance) {
    return null;
  }

  const balanceMinor = balance.balanceMinor ?? 0;
  const isLow = balanceMinor < 1000; // Less than $10

  return (
    <div className="px-3 py-2">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <Wallet className="h-4 w-4 text-muted-foreground" />
          <div className="text-xs">
            <span className="text-muted-foreground">Balance: </span>
            <span
              className={cn(
                'font-mono font-medium',
                isLow && 'text-warning',
              )}
            >
              {formatCredits(balanceMinor, balance.currency ?? 'USD')}
            </span>
          </div>
        </div>

        <CreditsTopUpDialog
          trigger={
            <Button variant="ghost" size="icon" className="h-6 w-6">
              <Plus className="h-3 w-3" />
            </Button>
          }
        />
      </div>

      {isLow && (
        <div className="flex items-center gap-1 mt-1 text-xs text-warning">
          <AlertCircle className="h-3 w-3" />
          Low balance
        </div>
      )}
    </div>
  );
}

// ============================================================================
// Compact Variant
// ============================================================================

function CompactBalance() {
  const { data: balance, isLoading } = useCreditsBalance({
    refetchInterval: 30000,
  });

  if (isLoading) {
    return (
      <div className="h-8 w-20 bg-muted animate-pulse rounded" />
    );
  }

  if (!balance) {
    return null;
  }

  const balanceMinor = balance.balanceMinor ?? 0;
  const isLow = balanceMinor < 1000;

  return (
    <CreditsTopUpDialog
      trigger={
        <Button
          variant="ghost"
          size="sm"
          className={cn(
            'font-mono text-sm',
            isLow && 'text-warning hover:text-warning',
          )}
        >
          <Wallet className="mr-1 h-4 w-4" />
          {formatCredits(balanceMinor, balance.currency ?? 'USD')}
          {isLow && <AlertCircle className="ml-1 h-3 w-3" />}
        </Button>
      }
    />
  );
}

// ============================================================================
// Full Variant
// ============================================================================

function FullBalance() {
  const { data: balance, isLoading, error, refetch } = useCreditsBalance({
    refetchInterval: 30000,
  });

  if (isLoading) {
    return (
      <div className="p-6 rounded-xl border bg-card">
        <div className="space-y-3">
          <div className="h-5 w-24 bg-muted animate-pulse rounded" />
          <div className="h-8 w-32 bg-muted animate-pulse rounded" />
          <div className="h-4 w-20 bg-muted animate-pulse rounded" />
        </div>
      </div>
    );
  }

  if (error) {
    return (
      <div className="p-6 rounded-xl border border-destructive/50 bg-destructive/5">
        <div className="flex items-center gap-2 text-destructive">
          <AlertCircle className="h-5 w-5" />
          <span>Failed to load balance</span>
        </div>
        <Button
          variant="outline"
          size="sm"
          onClick={() => refetch()}
          className="mt-2"
        >
          Retry
        </Button>
      </div>
    );
  }

  if (!balance) {
    return null;
  }

  const balanceMinor = balance.balanceMinor ?? 0;
  const isLow = balanceMinor < 1000;

  return (
    <div
      className={cn(
        'p-6 rounded-xl border bg-card',
        isLow && 'border-warning/50 bg-warning/5',
      )}
    >
      <div className="flex items-start justify-between">
        <div>
          <div className="flex items-center gap-2 text-sm text-muted-foreground mb-2">
            <Wallet className="h-4 w-4" />
            Credit Balance
          </div>

          <div
            className={cn(
              'text-3xl font-bold font-mono',
              isLow && 'text-warning',
            )}
          >
            {formatCredits(balanceMinor, balance.currency ?? 'USD')}
          </div>

          {balance.estimatedRuns !== undefined && (
            <div className="text-sm text-muted-foreground mt-1">
              ~{balance.estimatedRuns.toLocaleString()} runs remaining
            </div>
          )}

          {isLow && (
            <div className="flex items-center gap-1 mt-2 text-sm text-warning">
              <AlertCircle className="h-4 w-4" />
              Low balance - add credits to continue running helpers
            </div>
          )}
        </div>

        <CreditsTopUpDialog
          trigger={
            <Button size="sm">
              <Plus className="mr-1 h-4 w-4" />
              Add Credits
            </Button>
          }
        />
      </div>

      {balance.lastUpdated && (
        <div className="text-xs text-muted-foreground mt-4">
          Last updated:{' '}
          {new Date(balance.lastUpdated).toLocaleTimeString()}
        </div>
      )}
    </div>
  );
}

// ============================================================================
// Main Component
// ============================================================================

export function BalanceWidget({
  variant = 'full',
  className,
}: BalanceWidgetProps) {
  return (
    <div className={className}>
      {variant === 'sidebar' && <SidebarBalance />}
      {variant === 'compact' && <CompactBalance />}
      {variant === 'full' && <FullBalance />}
    </div>
  );
}

export default BalanceWidget;
