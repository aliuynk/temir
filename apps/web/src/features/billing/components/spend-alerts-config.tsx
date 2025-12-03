'use client';

import { useState, useEffect } from 'react';
import {
  Badge,
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  Input,
  Label,
  Progress,
  Skeleton,
  Switch,
  cn,
} from '@ac/ui';
import {
  AlertCircle,
  AlertTriangle,
  Bell,
  BellOff,
  CheckCircle2,
  Loader2,
  Shield,
  TrendingUp,
} from 'lucide-react';
import { toast } from 'sonner';

import {
  useSpendAlerts,
  useUpdateSpendAlerts,
  type SpendAlertsConfigType,
  type SpendAlertStatus,
} from '../hooks/use-billing-v2';
import { formatCredits } from '../utils';

// ============================================================================
// Types
// ============================================================================

interface SpendAlertsConfigProps {
  className?: string;
}

// ============================================================================
// Alert Status Badge
// ============================================================================

function AlertStatusBadge({ status }: { status: SpendAlertStatus }) {
  const variants: Record<
    SpendAlertStatus,
    { variant: 'default' | 'secondary' | 'destructive'; icon: typeof CheckCircle2; label: string }
  > = {
    ok: { variant: 'default', icon: CheckCircle2, label: 'Within budget' },
    warning: { variant: 'secondary', icon: AlertTriangle, label: 'Approaching limit' },
    exceeded: { variant: 'destructive', icon: AlertCircle, label: 'Limit exceeded' },
  };

  const config = variants[status];
  const Icon = config.icon;

  return (
    <Badge variant={config.variant} className="gap-1">
      <Icon className="h-3 w-3" />
      {config.label}
    </Badge>
  );
}

// ============================================================================
// Spend Progress
// ============================================================================

function SpendProgress({
  currentSpend,
  limit,
  percentUsed,
  alertStatus,
  currency,
}: {
  currentSpend: number;
  limit: number | null;
  percentUsed: number;
  alertStatus: SpendAlertStatus;
  currency: string;
}) {
  const progressColor =
    alertStatus === 'exceeded'
      ? 'bg-destructive'
      : alertStatus === 'warning'
        ? 'bg-warning'
        : 'bg-primary';

  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between text-sm">
        <span className="text-muted-foreground">Current month spend</span>
        <span className="font-mono font-medium">
          {formatCredits(currentSpend, currency)}
          {limit && (
            <span className="text-muted-foreground">
              {' '}
              / {formatCredits(limit, currency)}
            </span>
          )}
        </span>
      </div>
      {limit && (
        <>
          <div className="relative h-2 bg-muted rounded-full overflow-hidden">
            <div
              className={cn('absolute inset-y-0 left-0 rounded-full transition-all', progressColor)}
              style={{ width: `${Math.min(percentUsed, 100)}%` }}
            />
          </div>
          <div className="text-xs text-muted-foreground text-right">
            {percentUsed}% of monthly budget
          </div>
        </>
      )}
    </div>
  );
}

// ============================================================================
// Config Form
// ============================================================================

function ConfigForm({
  config,
  onUpdate,
  isUpdating,
}: {
  config: SpendAlertsConfigType;
  onUpdate: (params: Partial<SpendAlertsConfigType>) => void;
  isUpdating: boolean;
}) {
  const [enabled, setEnabled] = useState(config.enabled);
  const [limitAmount, setLimitAmount] = useState(
    config.monthlyLimitMinor ? (config.monthlyLimitMinor / 100).toString() : '',
  );
  const [threshold, setThreshold] = useState(config.warningThresholdPercent.toString());
  const [hardLimit, setHardLimit] = useState(config.hardLimit);
  const [emailAlerts, setEmailAlerts] = useState(config.emailAlerts);

  const hasChanges =
    enabled !== config.enabled ||
    (enabled &&
      (limitAmount !== (config.monthlyLimitMinor ? (config.monthlyLimitMinor / 100).toString() : '') ||
        threshold !== config.warningThresholdPercent.toString() ||
        hardLimit !== config.hardLimit ||
        emailAlerts !== config.emailAlerts));

  const handleSave = () => {
    const limitMinor = limitAmount ? Math.round(parseFloat(limitAmount) * 100) : undefined;

    onUpdate({
      enabled,
      monthlyLimitMinor: limitMinor,
      warningThresholdPercent: parseInt(threshold, 10),
      hardLimit,
      emailAlerts,
    });
  };

  return (
    <div className="space-y-6">
      {/* Enable/Disable Toggle */}
      <div className="flex items-center justify-between">
        <div className="space-y-0.5">
          <Label htmlFor="enabled" className="text-base font-medium">
            Enable spend alerts
          </Label>
          <p className="text-sm text-muted-foreground">
            Get notified when approaching your spending limit
          </p>
        </div>
        <Switch id="enabled" checked={enabled} onCheckedChange={setEnabled} />
      </div>

      {enabled && (
        <>
          {/* Monthly Limit */}
          <div className="space-y-2">
            <Label htmlFor="limit">Monthly spending limit (USD)</Label>
            <div className="relative">
              <span className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground">
                $
              </span>
              <Input
                id="limit"
                type="number"
                placeholder="500"
                className="pl-7"
                value={limitAmount}
                onChange={(e) => setLimitAmount(e.target.value)}
                min={1}
                step={1}
              />
            </div>
            <p className="text-xs text-muted-foreground">
              Leave empty for no limit
            </p>
          </div>

          {/* Warning Threshold */}
          <div className="space-y-2">
            <Label htmlFor="threshold">Warning threshold</Label>
            <div className="relative">
              <Input
                id="threshold"
                type="number"
                className="pr-8"
                value={threshold}
                onChange={(e) => setThreshold(e.target.value)}
                min={1}
                max={100}
              />
              <span className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground">
                %
              </span>
            </div>
            <p className="text-xs text-muted-foreground">
              Send warning when this percentage of limit is reached
            </p>
          </div>

          {/* Hard Limit */}
          <div className="flex items-center justify-between">
            <div className="space-y-0.5">
              <Label htmlFor="hardLimit" className="flex items-center gap-2">
                <Shield className="h-4 w-4" />
                Hard limit
              </Label>
              <p className="text-sm text-muted-foreground">
                Block runs when limit is exceeded
              </p>
            </div>
            <Switch
              id="hardLimit"
              checked={hardLimit}
              onCheckedChange={setHardLimit}
            />
          </div>

          {/* Email Alerts */}
          <div className="flex items-center justify-between">
            <div className="space-y-0.5">
              <Label htmlFor="emailAlerts" className="flex items-center gap-2">
                {emailAlerts ? (
                  <Bell className="h-4 w-4" />
                ) : (
                  <BellOff className="h-4 w-4" />
                )}
                Email notifications
              </Label>
              <p className="text-sm text-muted-foreground">
                Send email when alerts are triggered
              </p>
            </div>
            <Switch
              id="emailAlerts"
              checked={emailAlerts}
              onCheckedChange={setEmailAlerts}
            />
          </div>
        </>
      )}

      {/* Save Button */}
      {hasChanges && (
        <div className="pt-4 border-t">
          <Button onClick={handleSave} disabled={isUpdating} className="w-full">
            {isUpdating ? (
              <>
                <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                Saving...
              </>
            ) : (
              'Save changes'
            )}
          </Button>
        </div>
      )}
    </div>
  );
}

// ============================================================================
// Skeleton Loader
// ============================================================================

function SpendAlertsSkeleton() {
  return (
    <div className="space-y-6">
      <div className="space-y-2">
        <Skeleton className="h-4 w-32" />
        <Skeleton className="h-2 w-full" />
      </div>
      <div className="flex items-center justify-between">
        <Skeleton className="h-4 w-40" />
        <Skeleton className="h-6 w-12 rounded-full" />
      </div>
      <Skeleton className="h-10 w-full" />
      <Skeleton className="h-10 w-full" />
    </div>
  );
}

// ============================================================================
// Error State
// ============================================================================

function ErrorState({ onRetry }: { onRetry: () => void }) {
  return (
    <div className="flex flex-col items-center justify-center py-8 text-center">
      <div className="h-12 w-12 rounded-full bg-destructive/10 flex items-center justify-center mb-4">
        <AlertCircle className="h-6 w-6 text-destructive" />
      </div>
      <h3 className="text-lg font-medium">Failed to load spend alerts</h3>
      <p className="text-sm text-muted-foreground mt-1 mb-4">
        There was an error loading your alert configuration.
      </p>
      <Button variant="outline" size="sm" onClick={onRetry}>
        Try again
      </Button>
    </div>
  );
}

// ============================================================================
// Main Component
// ============================================================================

export function SpendAlertsConfig({ className }: SpendAlertsConfigProps) {
  const { data: config, isLoading, error, refetch } = useSpendAlerts();
  const updateAlerts = useUpdateSpendAlerts();

  const handleUpdate = async (params: Partial<SpendAlertsConfigType>) => {
    try {
      await updateAlerts.mutateAsync({
        enabled: params.enabled ?? config?.enabled ?? false,
        // Convert null to undefined for API compatibility
        monthlyLimitMinor: params.monthlyLimitMinor ?? undefined,
        warningThresholdPercent: params.warningThresholdPercent,
        hardLimit: params.hardLimit,
        emailAlerts: params.emailAlerts,
      });
      toast.success('Spend alerts updated');
    } catch (err) {
      toast.error('Failed to update spend alerts');
    }
  };

  return (
    <Card className={cn(className)}>
      <CardHeader>
        <div className="flex items-center justify-between">
          <div>
            <CardTitle className="flex items-center gap-2">
              <TrendingUp className="h-5 w-5" />
              Spend Alerts
            </CardTitle>
            <CardDescription>
              Set budgets and receive alerts for your spending.
            </CardDescription>
          </div>
          {config && config.enabled && (
            <AlertStatusBadge status={config.alertStatus} />
          )}
        </div>
      </CardHeader>
      <CardContent>
        {isLoading && <SpendAlertsSkeleton />}

        {error && <ErrorState onRetry={() => refetch()} />}

        {!isLoading && !error && config && (
          <div className="space-y-6">
            {/* Spend Progress */}
            {config.enabled && (
              <SpendProgress
                currentSpend={config.currentMonthSpendMinor}
                limit={config.monthlyLimitMinor}
                percentUsed={config.percentUsed}
                alertStatus={config.alertStatus}
                currency="USD"
              />
            )}

            {/* Config Form */}
            <ConfigForm
              config={config}
              onUpdate={handleUpdate}
              isUpdating={updateAlerts.isPending}
            />
          </div>
        )}
      </CardContent>
    </Card>
  );
}

export default SpendAlertsConfig;

