'use client';

import { useState } from 'react';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  Button,
  Badge,
  Input,
  Label,
} from '@ac/ui';
import { Check, Loader2, Zap } from 'lucide-react';
import { formatMinorCurrency, type HostingCreditPackage } from '@ac/api-client';

import { useHostingPackages, useCreateHostingCheckout } from '../hooks/use-hosting-credits';

interface HostingPackagesDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

export function HostingPackagesDialog({ open, onOpenChange }: HostingPackagesDialogProps) {
  const { data: packagesData, isLoading: packagesLoading } = useHostingPackages();
  const checkout = useCreateHostingCheckout();

  const [selectedPackageId, setSelectedPackageId] = useState<string | null>(null);
  const [customAmount, setCustomAmount] = useState<string>('');
  const [isCustom, setIsCustom] = useState(false);

  const handleSelectPackage = (pkg: HostingCreditPackage) => {
    setSelectedPackageId(pkg.id);
    setIsCustom(false);
    setCustomAmount('');
  };

  const handleSelectCustom = () => {
    setSelectedPackageId(null);
    setIsCustom(true);
  };

  const handleCheckout = async () => {
    let amountMinor: number;
    let packageId: string | undefined;

    if (isCustom) {
      const amount = parseFloat(customAmount);
      if (isNaN(amount) || amount < 5) {
        return; // Validation error
      }
      amountMinor = Math.round(amount * 100);
    } else {
      const pkg = packagesData?.packages.find((p) => p.id === selectedPackageId);
      if (!pkg) return;
      amountMinor = pkg.amountMinor;
      packageId = pkg.id;
    }

    const baseUrl = window.location.origin;
    await checkout.mutateAsync({
      amountMinor,
      packageId,
      successUrl: `${baseUrl}/console/builder/hosting?success=true`,
      cancelUrl: `${baseUrl}/console/builder/hosting?cancelled=true`,
    });
  };

  const isValid = isCustom
    ? parseFloat(customAmount) >= 5
    : selectedPackageId !== null;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-2xl">
        <DialogHeader>
          <DialogTitle>Add Hosting Credits</DialogTitle>
          <DialogDescription>
            Purchase hosting credits to run L2/L3 helpers on platform infrastructure.
          </DialogDescription>
        </DialogHeader>

        {packagesLoading ? (
          <div className="flex items-center justify-center py-8">
            <Loader2 className="h-8 w-8 animate-spin text-muted-foreground" />
          </div>
        ) : (
          <div className="space-y-6">
            {/* Package Grid */}
            <div className="grid grid-cols-2 md:grid-cols-3 gap-3">
              {packagesData?.packages.map((pkg) => (
                <button
                  key={pkg.id}
                  onClick={() => handleSelectPackage(pkg)}
                  className={`relative flex flex-col items-center p-4 rounded-lg border-2 transition-all ${
                    selectedPackageId === pkg.id
                      ? 'border-primary bg-primary/5'
                      : 'border-muted hover:border-primary/50'
                  }`}
                >
                  {pkg.popular && (
                    <Badge className="absolute -top-2 right-2" variant="default">
                      Popular
                    </Badge>
                  )}
                  {selectedPackageId === pkg.id && (
                    <Check className="absolute top-2 left-2 h-4 w-4 text-primary" />
                  )}

                  <span className="text-lg font-bold">
                    {formatMinorCurrency(pkg.amountMinor, pkg.currency)}
                  </span>
                  <span className="text-sm text-muted-foreground">{pkg.name}</span>

                  {pkg.bonusPercent > 0 && (
                    <Badge variant="secondary" className="mt-2">
                      +{pkg.bonusPercent}% Bonus
                    </Badge>
                  )}

                  <div className="flex items-center gap-1 mt-2 text-xs text-muted-foreground">
                    <Zap className="h-3 w-3" />
                    ~{pkg.estimatedRuns} runs
                  </div>
                </button>
              ))}
            </div>

            {/* Custom Amount */}
            <div className="space-y-3">
              <button
                onClick={handleSelectCustom}
                className={`w-full p-3 rounded-lg border-2 transition-all ${
                  isCustom
                    ? 'border-primary bg-primary/5'
                    : 'border-muted hover:border-primary/50'
                }`}
              >
                <span className="font-medium">Custom Amount</span>
              </button>

              {isCustom && (
                <div className="space-y-2">
                  <Label htmlFor="custom-amount">Amount (USD)</Label>
                  <div className="relative">
                    <span className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground">
                      $
                    </span>
                    <Input
                      id="custom-amount"
                      type="number"
                      min="5"
                      step="1"
                      placeholder="Enter amount"
                      value={customAmount}
                      onChange={(e) => setCustomAmount(e.target.value)}
                      className="pl-7"
                    />
                  </div>
                  <p className="text-xs text-muted-foreground">
                    Minimum: $5.00 | Maximum: $1,000,000.00
                  </p>
                </div>
              )}
            </div>

            {/* Summary */}
            {isValid && (
              <div className="rounded-lg bg-muted p-4 space-y-2">
                <div className="flex justify-between text-sm">
                  <span>Amount</span>
                  <span className="font-medium">
                    {isCustom
                      ? `$${parseFloat(customAmount).toFixed(2)}`
                      : formatMinorCurrency(
                          packagesData?.packages.find((p) => p.id === selectedPackageId)?.amountMinor ?? 0,
                          'USD',
                        )}
                  </span>
                </div>
                {!isCustom && (
                  <>
                    {(() => {
                      const pkg = packagesData?.packages.find((p) => p.id === selectedPackageId);
                      if (pkg?.bonusPercent && pkg.bonusPercent > 0) {
                        const bonus = Math.floor((pkg.amountMinor * pkg.bonusPercent) / 100);
                        return (
                          <>
                            <div className="flex justify-between text-sm text-green-600">
                              <span>Bonus (+{pkg.bonusPercent}%)</span>
                              <span>+{formatMinorCurrency(bonus, 'USD')}</span>
                            </div>
                            <div className="flex justify-between font-medium border-t pt-2">
                              <span>Total Credits</span>
                              <span>{formatMinorCurrency(pkg.amountMinor + bonus, 'USD')}</span>
                            </div>
                          </>
                        );
                      }
                      return null;
                    })()}
                  </>
                )}
              </div>
            )}

            {/* Checkout Button */}
            <Button
              onClick={handleCheckout}
              disabled={!isValid || checkout.isPending}
              className="w-full"
              size="lg"
            >
              {checkout.isPending ? (
                <>
                  <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                  Processing...
                </>
              ) : (
                'Continue to Payment'
              )}
            </Button>

            <p className="text-xs text-center text-muted-foreground">
              Payments are processed securely by Stripe.
            </p>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}


