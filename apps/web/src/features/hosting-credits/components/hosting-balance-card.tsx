'use client';

import { Card, CardContent, CardDescription, CardHeader, CardTitle, Button, Badge } from '@ac/ui';
import { Server, AlertTriangle, TrendingUp, Zap } from 'lucide-react';
import { formatMinorCurrency } from '@ac/api-client';

import { useHostingBalance } from '../hooks/use-hosting-credits';

interface HostingBalanceCardProps {
  onAddCredits?: () => void;
}

export function HostingBalanceCard({ onAddCredits }: HostingBalanceCardProps) {
  const { data: balance, isLoading, error } = useHostingBalance();

  if (isLoading) {
    return (
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Server className="h-5 w-5" />
            Hosting Credits
          </CardTitle>
        </CardHeader>
        <CardContent>
          <div className="animate-pulse space-y-3">
            <div className="h-8 bg-muted rounded w-32" />
            <div className="h-4 bg-muted rounded w-48" />
          </div>
        </CardContent>
      </Card>
    );
  }

  if (error) {
    return (
      <Card className="border-destructive">
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-destructive">
            <AlertTriangle className="h-5 w-5" />
            Error Loading Balance
          </CardTitle>
        </CardHeader>
        <CardContent>
          <p className="text-sm text-muted-foreground">
            Failed to load hosting credits balance. Please try again.
          </p>
        </CardContent>
      </Card>
    );
  }

  const isLow = (balance?.availableMinor ?? 0) < (balance?.minimumRequired ?? 100);
  const hasReserved = (balance?.reservedMinor ?? 0) > 0;

  return (
    <Card className={isLow ? 'border-warning' : ''}>
      <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
        <div>
          <CardTitle className="flex items-center gap-2 text-sm font-medium">
            <Server className="h-4 w-4" />
            Hosting Credits
          </CardTitle>
          <CardDescription>
            Credits for running L2/L3 helpers on platform infrastructure
          </CardDescription>
        </div>
        {balance?.enforcementEnabled && (
          <Badge variant={isLow ? 'destructive' : 'secondary'}>
            {isLow ? 'Low Balance' : 'Active'}
          </Badge>
        )}
      </CardHeader>
      <CardContent className="space-y-4">
        {/* Balance Display */}
        <div>
          <div className="text-3xl font-bold">
            {formatMinorCurrency(balance?.availableMinor ?? 0, balance?.currency ?? 'USD')}
          </div>
          <p className="text-xs text-muted-foreground">
            Available credits
          </p>
        </div>

        {/* Reserved Credits */}
        {hasReserved && (
          <div className="flex items-center gap-2 text-sm">
            <TrendingUp className="h-4 w-4 text-muted-foreground" />
            <span className="text-muted-foreground">
              {formatMinorCurrency(balance?.reservedMinor ?? 0, balance?.currency)} reserved for active runs
            </span>
          </div>
        )}

        {/* Estimated Runs */}
        <div className="flex items-center gap-2 text-sm">
          <Zap className="h-4 w-4 text-muted-foreground" />
          <span className="text-muted-foreground">
            ~{balance?.estimatedRuns ?? 0} estimated runs remaining
          </span>
        </div>

        {/* Low Balance Warning */}
        {isLow && balance?.enforcementEnabled && (
          <div className="rounded-md bg-warning/10 p-3 text-sm">
            <div className="flex items-start gap-2">
              <AlertTriangle className="h-4 w-4 text-warning mt-0.5" />
              <div>
                <p className="font-medium text-warning">Low Balance Warning</p>
                <p className="text-muted-foreground">
                  Minimum {formatMinorCurrency(balance?.minimumRequired ?? 100, balance?.currency)} required to run L2/L3 helpers.
                </p>
              </div>
            </div>
          </div>
        )}

        {/* Add Credits Button */}
        <Button
          onClick={onAddCredits}
          variant={isLow ? 'default' : 'outline'}
          className="w-full"
        >
          Add Hosting Credits
        </Button>
      </CardContent>
    </Card>
  );
}


