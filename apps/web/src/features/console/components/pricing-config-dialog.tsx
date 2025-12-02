'use client';

import { useState, useEffect } from 'react';
import {
  Badge,
  Button,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  Input,
  Label,
  Progress,
  RadioGroup,
  RadioGroupItem,
  Separator,
  cn,
} from '@ac/ui';
import {
  useUpdateInstallPricing,
  useResetTrialUsage,
  type Install,
  type InstallPricing,
} from '../hooks/use-installs';
import {
  calculateTrialProgress,
  formatPricingMode,
  getPricingModeVariant,
} from '../utils/pricing';
import {
  AlertCircle,
  DollarSign,
  Gift,
  Loader2,
  RefreshCw,
  Sparkles,
  Timer,
  Zap,
} from 'lucide-react';

// ============================================================================
// Types
// ============================================================================

interface PricingConfigDialogProps {
  install: Install;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onSuccess?: () => void;
}

// ============================================================================
// Mode Selector
// ============================================================================

interface ModeSelectorProps {
  value: 'free' | 'trial' | 'paid';
  onChange: (value: 'free' | 'trial' | 'paid') => void;
}

function ModeSelector({ value, onChange }: ModeSelectorProps) {
  const modes = [
    {
      id: 'free' as const,
      label: 'Free',
      description: 'Users can run this helper for free',
      icon: Gift,
      color: 'text-success',
      bgColor: 'bg-success/10',
    },
    {
      id: 'trial' as const,
      label: 'Trial',
      description: 'Free for a limited time or number of runs',
      icon: Timer,
      color: 'text-warning',
      bgColor: 'bg-warning/10',
    },
    {
      id: 'paid' as const,
      label: 'Paid',
      description: 'Charge a fixed price per run',
      icon: DollarSign,
      color: 'text-primary',
      bgColor: 'bg-primary/10',
    },
  ];

  return (
    <RadioGroup
      value={value}
      onValueChange={(v) => onChange(v as typeof value)}
      className="grid grid-cols-3 gap-3"
    >
      {modes.map((mode) => (
        <label
          key={mode.id}
          className={cn(
            'relative flex flex-col items-center p-4 rounded-lg border-2 cursor-pointer transition-all',
            value === mode.id
              ? 'border-primary bg-primary/5'
              : 'border-border hover:border-primary/50',
          )}
        >
          <RadioGroupItem value={mode.id} className="sr-only" />
          <div className={cn('p-2 rounded-full mb-2', mode.bgColor)}>
            <mode.icon className={cn('h-5 w-5', mode.color)} />
          </div>
          <span className="font-medium text-sm">{mode.label}</span>
          <span className="text-xs text-muted-foreground text-center mt-1">
            {mode.description}
          </span>
        </label>
      ))}
    </RadioGroup>
  );
}

// ============================================================================
// Trial Usage Display
// ============================================================================

interface TrialUsageDisplayProps {
  install: Install;
  onReset: () => void;
  isResetting: boolean;
}

function TrialUsageDisplay({ install, onReset, isResetting }: TrialUsageDisplayProps) {
  const { trialUsage, pricing } = install;

  if (!trialUsage) return null;

  const progress = calculateTrialProgress(trialUsage, pricing);

  return (
    <div className="space-y-3 p-4 bg-muted/50 rounded-lg">
      <div className="flex items-center justify-between">
        <h4 className="text-sm font-medium">Trial Usage</h4>
        <Button
          variant="ghost"
          size="sm"
          onClick={onReset}
          disabled={isResetting}
          className="h-7 text-xs"
        >
          {isResetting ? (
            <Loader2 className="mr-1 h-3 w-3 animate-spin" />
          ) : (
            <RefreshCw className="mr-1 h-3 w-3" />
          )}
          Reset
        </Button>
      </div>

      <div className="space-y-2">
        {/* Runs Usage */}
        {pricing?.trial?.runsLimit && (
          <div className="space-y-1">
            <div className="flex justify-between text-xs">
              <span className="text-muted-foreground">Runs</span>
              <span>
                {trialUsage.runsUsed} / {pricing.trial.runsLimit}
              </span>
            </div>
            <Progress value={progress.runsPercent ?? 0} className="h-1.5" />
          </div>
        )}

        {/* Credits Usage */}
        {pricing?.trial?.creditsLimitMinor && trialUsage.creditsUsedMinor !== undefined && (
          <div className="space-y-1">
            <div className="flex justify-between text-xs">
              <span className="text-muted-foreground">Credits</span>
              <span>
                ${((trialUsage.creditsUsedMinor ?? 0) / 100).toFixed(2)} / $
                {(pricing.trial.creditsLimitMinor / 100).toFixed(2)}
              </span>
            </div>
            <Progress value={progress.creditsPercent ?? 0} className="h-1.5" />
          </div>
        )}

        {/* Raw counts if no limits set */}
        {!pricing?.trial?.runsLimit && !pricing?.trial?.creditsLimitMinor && (
          <div className="text-sm text-muted-foreground">
            {trialUsage.runsUsed} runs, $
            {((trialUsage.creditsUsedMinor ?? 0) / 100).toFixed(2)} spent
          </div>
        )}
      </div>
    </div>
  );
}

// ============================================================================
// Main Dialog Component
// ============================================================================

export function PricingConfigDialog({
  install,
  open,
  onOpenChange,
  onSuccess,
}: PricingConfigDialogProps) {
  const updatePricing = useUpdateInstallPricing();
  const resetTrial = useResetTrialUsage();

  // Form state
  const [mode, setMode] = useState<'free' | 'trial' | 'paid'>(
    install.pricing?.mode ?? 'paid',
  );
  const [paidPriceMinor, setPaidPriceMinor] = useState<number>(
    install.pricing?.paidPriceMinor ?? 100,
  );
  const [trialRunsLimit, setTrialRunsLimit] = useState<number | undefined>(
    install.pricing?.trial?.runsLimit,
  );
  const [trialCreditsLimitMinor, setTrialCreditsLimitMinor] = useState<number | undefined>(
    install.pricing?.trial?.creditsLimitMinor,
  );
  const [trialUntil, setTrialUntil] = useState<string | undefined>(
    install.pricing?.trial?.until,
  );

  // Reset form when install changes
  useEffect(() => {
    if (open) {
      setMode(install.pricing?.mode ?? 'paid');
      setPaidPriceMinor(install.pricing?.paidPriceMinor ?? 100);
      setTrialRunsLimit(install.pricing?.trial?.runsLimit);
      setTrialCreditsLimitMinor(install.pricing?.trial?.creditsLimitMinor);
      setTrialUntil(install.pricing?.trial?.until);
    }
  }, [install, open]);

  const handleSave = async () => {
    try {
      await updatePricing.mutateAsync({
        installId: install.installId,
        mode,
        paidPriceMinor: mode === 'paid' ? paidPriceMinor : undefined,
        currency: install.pricing?.currency ?? 'USD',
        trial:
          mode === 'trial'
            ? {
                runsLimit: trialRunsLimit,
                creditsLimitMinor: trialCreditsLimitMinor,
                until: trialUntil,
              }
            : undefined,
      });
      onOpenChange(false);
      onSuccess?.();
    } catch (error) {
      console.error('Failed to update pricing:', error);
    }
  };

  const handleResetTrial = async () => {
    try {
      await resetTrial.mutateAsync(install.installId);
    } catch (error) {
      console.error('Failed to reset trial:', error);
    }
  };

  const priceInDollars = paidPriceMinor / 100;
  const isValid =
    mode === 'free' ||
    (mode === 'paid' && paidPriceMinor > 0) ||
    (mode === 'trial' &&
      (trialRunsLimit !== undefined || trialCreditsLimitMinor !== undefined || trialUntil));

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Sparkles className="h-5 w-5 text-primary" />
            Pricing Configuration
          </DialogTitle>
          <DialogDescription>
            Configure how <span className="font-medium">{install.helperName}</span> is
            priced for your workspace.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-6 py-4">
          {/* Current Status */}
          <div className="flex items-center justify-between p-3 bg-muted/50 rounded-lg">
            <div className="flex items-center gap-2">
              <span className="text-sm text-muted-foreground">Current Mode:</span>
              <Badge
                variant={
                  getPricingModeVariant(install.pricing?.mode ?? 'paid') === 'success'
                    ? 'default'
                    : 'secondary'
                }
                className={cn(
                  getPricingModeVariant(install.pricing?.mode ?? 'paid') === 'success' &&
                    'bg-success text-success-foreground',
                  getPricingModeVariant(install.pricing?.mode ?? 'paid') === 'warning' &&
                    'bg-warning text-warning-foreground',
                )}
              >
                {formatPricingMode(install.pricing?.mode ?? 'paid')}
              </Badge>
            </div>
            {install.pricing?.paidPriceMinor !== undefined && (
              <span className="font-mono text-sm">
                ${(install.pricing.paidPriceMinor / 100).toFixed(2)}/run
              </span>
            )}
          </div>

          <Separator />

          {/* Mode Selection */}
          <div className="space-y-3">
            <Label>Pricing Mode</Label>
            <ModeSelector value={mode} onChange={setMode} />
          </div>

          {/* Paid Mode Options */}
          {mode === 'paid' && (
            <div className="space-y-3">
              <Label htmlFor="price">Price per Run (USD)</Label>
              <div className="relative">
                <DollarSign className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                <Input
                  id="price"
                  type="number"
                  min="0.01"
                  step="0.01"
                  value={priceInDollars}
                  onChange={(e) => setPaidPriceMinor(Math.round(parseFloat(e.target.value) * 100))}
                  className="pl-9 font-mono"
                />
              </div>
              <p className="text-xs text-muted-foreground">
                Platform minimum applies. Price must meet or exceed platform floor.
              </p>
            </div>
          )}

          {/* Trial Mode Options */}
          {mode === 'trial' && (
            <div className="space-y-4">
              <div className="p-3 bg-warning/10 border border-warning/20 rounded-lg">
                <p className="text-sm text-warning flex items-center gap-2">
                  <AlertCircle className="h-4 w-4" />
                  Trial will convert to Paid mode when limits are reached.
                </p>
              </div>

              <div className="grid grid-cols-2 gap-4">
                <div className="space-y-2">
                  <Label htmlFor="runsLimit">Max Runs</Label>
                  <Input
                    id="runsLimit"
                    type="number"
                    min="1"
                    placeholder="Unlimited"
                    value={trialRunsLimit ?? ''}
                    onChange={(e) =>
                      setTrialRunsLimit(e.target.value ? parseInt(e.target.value, 10) : undefined)
                    }
                  />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="creditsLimit">Max Credits ($)</Label>
                  <Input
                    id="creditsLimit"
                    type="number"
                    min="0.01"
                    step="0.01"
                    placeholder="Unlimited"
                    value={trialCreditsLimitMinor ? trialCreditsLimitMinor / 100 : ''}
                    onChange={(e) =>
                      setTrialCreditsLimitMinor(
                        e.target.value ? Math.round(parseFloat(e.target.value) * 100) : undefined,
                      )
                    }
                  />
                </div>
              </div>

              <div className="space-y-2">
                <Label htmlFor="until">Trial End Date</Label>
                <Input
                  id="until"
                  type="date"
                  value={trialUntil?.split('T')[0] ?? ''}
                  onChange={(e) =>
                    setTrialUntil(e.target.value ? `${e.target.value}T23:59:59Z` : undefined)
                  }
                />
              </div>

              {/* Trial Usage */}
              {install.trialUsage && (
                <>
                  <Separator />
                  <TrialUsageDisplay
                    install={install}
                    onReset={handleResetTrial}
                    isResetting={resetTrial.isPending}
                  />
                </>
              )}
            </div>
          )}

          {/* Free Mode Info */}
          {mode === 'free' && (
            <div className="p-4 bg-success/10 border border-success/20 rounded-lg">
              <p className="text-sm text-success flex items-center gap-2">
                <Gift className="h-4 w-4" />
                Users can run this helper for free.
              </p>
              <p className="text-xs text-muted-foreground mt-2">
                Note: Platform minimums may still apply for hosted surfaces.
              </p>
            </div>
          )}
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button
            onClick={handleSave}
            disabled={!isValid || updatePricing.isPending}
          >
            {updatePricing.isPending ? (
              <>
                <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                Saving...
              </>
            ) : (
              <>
                <Zap className="mr-2 h-4 w-4" />
                Save Pricing
              </>
            )}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

export default PricingConfigDialog;
