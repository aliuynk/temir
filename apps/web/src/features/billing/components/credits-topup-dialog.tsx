'use client';

import { useState } from 'react';
import {
  Check,
  CreditCard,
  Loader2,
  Plus,
  Sparkles,
  Star,
  Zap,
} from 'lucide-react';

import {
  Badge,
  Button,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
  Input,
  Label,
  Separator,
} from '@ac/ui';
import { cn } from '@ac/ui';
import { useAuthStore } from '@/stores';
import {
  useCreditPackages,
  useCreditsBalance,
  useCreditsCheckout,
} from '@/features/console/hooks/use-credits';
import type { CreditPackage } from '@ac/api-client';
import {
  calculateBonus,
  calculateTotalCredits,
  formatCredits,
} from '@/features/billing/utils';

// ============================================================================
// Types
// ============================================================================

interface CreditsTopUpDialogProps {
  trigger?: React.ReactNode;
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
}

// ============================================================================
// Package Card Component
// ============================================================================

interface PackageCardProps {
  pkg: CreditPackage;
  selected: boolean;
  onSelect: () => void;
}

function PackageCard({ pkg, selected, onSelect }: PackageCardProps) {
  const bonus = calculateBonus(pkg);
  const total = calculateTotalCredits(pkg);

  return (
    <button
      type="button"
      onClick={onSelect}
      className={cn(
        'relative flex flex-col items-center p-4 rounded-xl border-2 transition-all',
        'hover:border-primary/50 hover:bg-accent/50',
        selected
          ? 'border-primary bg-primary/5 ring-2 ring-primary/20'
          : 'border-border bg-card',
        pkg.popular && 'ring-1 ring-primary/30',
      )}
    >
      {/* Popular badge */}
      {pkg.popular && (
        <div className="absolute -top-2.5 left-1/2 -translate-x-1/2">
          <Badge className="bg-primary text-primary-foreground text-xs px-2 py-0.5">
            <Star className="h-3 w-3 mr-1 fill-current" />
            Popular
          </Badge>
        </div>
      )}

      {/* Selection indicator */}
      {selected && (
        <div className="absolute top-2 right-2">
          <div className="h-5 w-5 rounded-full bg-primary flex items-center justify-center">
            <Check className="h-3 w-3 text-primary-foreground" />
          </div>
        </div>
      )}

      {/* Package name */}
      <span className="text-sm font-medium text-muted-foreground mb-1">
        {pkg.name}
      </span>

      {/* Price */}
      <span className="text-2xl font-bold">
        {formatCredits(pkg.amountMinor, pkg.currency ?? 'USD')}
      </span>

      {/* Bonus indicator */}
      {bonus > 0 && (
        <div className="mt-2 flex items-center gap-1 text-xs text-success">
          <Sparkles className="h-3 w-3" />
          <span>+{formatCredits(bonus)} bonus</span>
        </div>
      )}

      {/* Total credits */}
      <div className="mt-2 text-xs text-muted-foreground">
        {formatCredits(total)} total
      </div>
    </button>
  );
}

// ============================================================================
// Custom Amount Input
// ============================================================================

interface CustomAmountInputProps {
  value: number;
  onChange: (value: number) => void;
  selected: boolean;
  onSelect: () => void;
  min: number;
  max: number;
}

function CustomAmountInput({
  value,
  onChange,
  selected,
  onSelect,
  min,
  max,
}: CustomAmountInputProps) {
  const displayValue = value / 100;

  return (
    <div
      className={cn(
        'relative p-4 rounded-xl border-2 transition-all',
        selected
          ? 'border-primary bg-primary/5 ring-2 ring-primary/20'
          : 'border-border bg-card hover:border-primary/50',
      )}
    >
      <div className="flex items-center gap-3">
        <div
          className={cn(
            'h-8 w-8 rounded-full flex items-center justify-center',
            selected ? 'bg-primary' : 'bg-muted',
          )}
        >
          {selected ? (
            <Check className="h-4 w-4 text-primary-foreground" />
          ) : (
            <Plus className="h-4 w-4 text-muted-foreground" />
          )}
        </div>

        <div className="flex-1">
          <Label htmlFor="custom-amount" className="text-sm font-medium">
            Custom Amount
          </Label>
          <div className="relative mt-1">
            <span className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground">
              $
            </span>
            <Input
              id="custom-amount"
              type="number"
              min={min / 100}
              max={max / 100}
              step={1}
              value={displayValue}
              onChange={(e) => {
                const val = Math.round(parseFloat(e.target.value) * 100) || 0;
                onChange(Math.max(min, Math.min(max, val)));
              }}
              onFocus={onSelect}
              className="pl-7 h-9"
              placeholder="Enter amount"
            />
          </div>
        </div>
      </div>

      <p className="text-xs text-muted-foreground mt-2">
        Min: {formatCredits(min)} • Max: {formatCredits(max)}
      </p>
    </div>
  );
}

// ============================================================================
// Main Dialog Component
// ============================================================================

export function CreditsTopUpDialog({
  trigger,
  open: controlledOpen,
  onOpenChange: controlledOnOpenChange,
}: CreditsTopUpDialogProps) {
  const [internalOpen, setInternalOpen] = useState(false);
  const open = controlledOpen ?? internalOpen;
  const onOpenChange = controlledOnOpenChange ?? setInternalOpen;

  const [selectedPackageId, setSelectedPackageId] = useState<string | null>(null);
  const [customAmount, setCustomAmount] = useState(5000); // $50 default
  const [isCustom, setIsCustom] = useState(false);

  const { currentTenant } = useAuthStore();
  const tenantId = currentTenant?.id;

  const { data: packagesData, isLoading: packagesLoading } = useCreditPackages();
  const { data: balance } = useCreditsBalance();
  const checkout = useCreditsCheckout();

  const packages = packagesData?.packages ?? [];
  const minAmount = packagesData?.minimumAmountMinor ?? 100;
  const maxAmount = packagesData?.maximumAmountMinor ?? 100000000;

  const selectedPackage = selectedPackageId
    ? packages.find((p) => p.id === selectedPackageId)
    : null;

  const handleSelectPackage = (pkgId: string) => {
    setSelectedPackageId(pkgId);
    setIsCustom(false);
  };

  const handleSelectCustom = () => {
    setSelectedPackageId(null);
    setIsCustom(true);
  };

  const handleCheckout = async () => {
    const amount = isCustom ? customAmount : selectedPackage?.amountMinor;
    if (!amount || !tenantId) {
      console.error('Missing tenant or amount for credits checkout');
      return;
    }

    try {
      const result = await checkout.mutateAsync({
        tenantId,
        amountMinor: amount,
        packageId: selectedPackageId ?? undefined,
        successUrl: `${window.location.origin}/console/settings/billing?credits=success`,
        cancelUrl: `${window.location.origin}/console/settings/billing?credits=cancelled`,
      });

      // Redirect to Stripe Checkout
      if (!result.url) {
        throw new Error('Checkout did not return a redirect URL');
      }
      window.location.href = result.url;
    } catch (error) {
      console.error('Failed to create checkout:', error);
    }
  };

  const selectedAmount = isCustom ? customAmount : selectedPackage?.amountMinor ?? 0;
  const selectedBonus = selectedPackage ? calculateBonus(selectedPackage) : 0;
  const totalCredits = selectedAmount + selectedBonus;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogTrigger asChild>
        {trigger ?? (
          <Button>
            <Plus className="mr-2 h-4 w-4" />
            Add Credits
          </Button>
        )}
      </DialogTrigger>

      <DialogContent className="sm:max-w-xl">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <CreditCard className="h-5 w-5" />
            Add Credits
          </DialogTitle>
          <DialogDescription>
            Purchase credits to run helpers. Credits never expire.
          </DialogDescription>
        </DialogHeader>

        {/* Current Balance */}
        {balance && (
          <div className="flex items-center justify-between p-3 bg-muted/50 rounded-lg">
            <span className="text-sm text-muted-foreground">Current Balance</span>
            <span className="font-semibold font-mono">
              {formatCredits(balance.balanceMinor, balance.currency)}
            </span>
          </div>
        )}

        {/* Package Selection */}
        <div className="space-y-4">
          <Label className="text-base font-medium">Select Amount</Label>

          {packagesLoading ? (
            <div className="flex items-center justify-center py-8">
              <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
            </div>
          ) : (
            <>
              {/* Package Grid */}
              <div className="grid grid-cols-3 gap-3">
                {packages.map((pkg) => (
                  <PackageCard
                    key={pkg.id}
                    pkg={pkg}
                    selected={selectedPackageId === pkg.id && !isCustom}
                    onSelect={() => pkg.id && handleSelectPackage(pkg.id)}
                  />
                ))}
              </div>

              {/* Custom Amount */}
              <CustomAmountInput
                value={customAmount}
                onChange={setCustomAmount}
                selected={isCustom}
                onSelect={handleSelectCustom}
                min={minAmount}
                max={maxAmount}
              />
            </>
          )}
        </div>

        <Separator />

        {/* Summary */}
        <div className="space-y-2 p-4 bg-accent/50 rounded-lg">
          <div className="flex items-center justify-between text-sm">
            <span className="text-muted-foreground">Amount</span>
            <span className="font-mono">{formatCredits(selectedAmount)}</span>
          </div>

          {selectedBonus > 0 && (
            <div className="flex items-center justify-between text-sm text-success">
              <span className="flex items-center gap-1">
                <Sparkles className="h-3 w-3" />
                Bonus ({selectedPackage?.bonusPercent}%)
              </span>
              <span className="font-mono">+{formatCredits(selectedBonus)}</span>
            </div>
          )}

          <Separator className="my-2" />

          <div className="flex items-center justify-between font-semibold">
            <span>Total Credits</span>
            <span className="font-mono text-lg">{formatCredits(totalCredits)}</span>
          </div>
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button
            onClick={handleCheckout}
            disabled={
              (!isCustom && !selectedPackageId) ||
              (isCustom && customAmount < minAmount) ||
              checkout.isPending
            }
          >
            {checkout.isPending ? (
              <>
                <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                Processing...
              </>
            ) : (
              <>
                <Zap className="mr-2 h-4 w-4" />
                Proceed to Checkout
              </>
            )}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

export default CreditsTopUpDialog;
