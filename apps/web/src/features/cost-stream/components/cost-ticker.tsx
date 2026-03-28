'use client';

import { useEffect, useMemo, useState } from 'react';

import { Badge } from '@temir/ui/badge';
import { Card, CardContent, CardHeader, CardTitle } from '@temir/ui/card';
import { Progress } from '@temir/ui/progress';
import { Separator } from '@temir/ui/separator';

interface CostSource {
  modelId: string;
  modelName?: string;
  costMinor: number;
  status: 'running' | 'completed' | 'failed';
  durationMs?: number;
}

interface CostTickerProps {
  runId: string;
  cumulativeMinor: number;
  budgetCeilingMinor: number;
  sourceCosts: Record<string, number>;
  sourceStatuses?: Record<string, 'running' | 'completed' | 'failed'>;
  status: 'active' | 'paused' | 'completed' | 'exceeded';
  currency?: string;
}

function formatCost(minor: number, currency = 'USD'): string {
  const amount = minor / 100;
  return new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency,
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(amount);
}

function getStatusIndicator(status: 'running' | 'completed' | 'failed'): string {
  switch (status) {
    case 'running':
      return '⟳';
    case 'completed':
      return '✓';
    case 'failed':
      return '✗';
  }
}

function getStatusColor(
  status: 'active' | 'paused' | 'completed' | 'exceeded',
): string {
  switch (status) {
    case 'active':
      return 'text-blue-600';
    case 'completed':
      return 'text-green-600';
    case 'exceeded':
      return 'text-red-600';
    case 'paused':
      return 'text-yellow-600';
  }
}

export function CostTicker({
  runId,
  cumulativeMinor,
  budgetCeilingMinor,
  sourceCosts,
  sourceStatuses = {},
  status,
  currency = 'USD',
}: CostTickerProps) {
  const [animate, setAnimate] = useState(false);

  useEffect(() => {
    setAnimate(true);
    const timeout = setTimeout(() => setAnimate(false), 300);
    return () => clearTimeout(timeout);
  }, [cumulativeMinor]);

  const budgetUsagePercent = useMemo(() => {
    if (budgetCeilingMinor <= 0) return 0;
    return Math.min(100, (cumulativeMinor / budgetCeilingMinor) * 100);
  }, [cumulativeMinor, budgetCeilingMinor]);

  const sources = useMemo(() => {
    return Object.entries(sourceCosts).map(([modelId, costMinor]) => ({
      modelId,
      costMinor,
      status: sourceStatuses[modelId] ?? 'completed' as const,
    }));
  }, [sourceCosts, sourceStatuses]);

  const budgetRemaining = budgetCeilingMinor > 0
    ? budgetCeilingMinor - cumulativeMinor
    : null;

  return (
    <Card className="w-full">
      <CardHeader className="pb-3">
        <div className="flex items-center justify-between">
          <CardTitle className="text-sm font-medium">Live Cost</CardTitle>
          <span
            className={`text-lg font-bold tabular-nums transition-transform ${
              animate ? 'scale-110' : 'scale-100'
            } ${getStatusColor(status)}`}
          >
            {formatCost(cumulativeMinor, currency)}
          </span>
        </div>
      </CardHeader>

      <CardContent className="space-y-3">
        {/* Source breakdown */}
        {sources.length > 0 && (
          <div className="space-y-2">
            {sources.map((source) => (
              <div
                key={source.modelId}
                className="flex items-center justify-between text-sm"
              >
                <div className="flex items-center gap-2">
                  <span
                    className={
                      source.status === 'running'
                        ? 'animate-spin text-blue-500'
                        : source.status === 'completed'
                          ? 'text-green-500'
                          : 'text-red-500'
                    }
                  >
                    {getStatusIndicator(source.status)}
                  </span>
                  <span className="text-muted-foreground truncate max-w-[180px]">
                    {source.modelId}
                  </span>
                </div>
                <span className="tabular-nums font-medium">
                  {formatCost(source.costMinor, currency)}
                </span>
              </div>
            ))}
          </div>
        )}

        {/* Budget progress */}
        {budgetCeilingMinor > 0 && (
          <>
            <Separator />
            <div className="space-y-1.5">
              <div className="flex justify-between text-xs text-muted-foreground">
                <span>Budget</span>
                <span>
                  {budgetRemaining != null && budgetRemaining >= 0
                    ? `${formatCost(budgetRemaining, currency)} remaining`
                    : 'Exceeded'}
                </span>
              </div>
              <Progress
                value={budgetUsagePercent}
                className={`h-2 ${
                  budgetUsagePercent >= 100
                    ? '[&>div]:bg-red-500'
                    : budgetUsagePercent >= 80
                      ? '[&>div]:bg-yellow-500'
                      : ''
                }`}
              />
              <div className="flex justify-between text-xs text-muted-foreground">
                <span>{Math.round(budgetUsagePercent)}% used</span>
                <span>{formatCost(budgetCeilingMinor, currency)} total</span>
              </div>
            </div>
          </>
        )}

        {/* Status badge */}
        <div className="flex justify-between items-center pt-1">
          <Badge
            variant={
              status === 'completed'
                ? 'default'
                : status === 'exceeded'
                  ? 'destructive'
                  : 'secondary'
            }
          >
            {status === 'active'
              ? 'Running'
              : status === 'completed'
                ? 'Complete'
                : status === 'exceeded'
                  ? 'Budget Exceeded'
                  : 'Paused'}
          </Badge>
          {status === 'completed' && (
            <button className="text-xs text-primary hover:underline">
              View Receipt
            </button>
          )}
        </div>
      </CardContent>
    </Card>
  );
}
