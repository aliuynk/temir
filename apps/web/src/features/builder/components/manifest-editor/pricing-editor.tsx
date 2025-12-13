'use client';

import { useCallback } from 'react';
import {
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  Input,
  Label,
  RadioGroup,
  RadioGroupItem,
  Separator,
  Switch,
} from '@ac/ui';
import { DollarSign, Percent, CreditCard, Layers } from 'lucide-react';
import type { HelperManifestPricing } from '@ac/api-client';

/**
 * Pricing Editor
 *
 * Provides a visual editor for configuring helper pricing.
 * Supports per-run, credit bucket, and hybrid pricing models.
 */

interface PricingEditorProps {
  pricing: HelperManifestPricing;
  onChange: (pricing: HelperManifestPricing) => void;
}

type PerRunPricing = Extract<HelperManifestPricing, { model: 'per_run' }>;
type CreditBucketPricing = Extract<HelperManifestPricing, { model: 'credit_bucket' }>;
type HybridPricing = Extract<HelperManifestPricing, { model: 'hybrid' }>;

export function PricingEditor({ pricing, onChange }: PricingEditorProps) {
  const handleModelChange = useCallback(
    (model: 'per_run' | 'credit_bucket' | 'hybrid') => {
      const currency = pricing.currency ?? 'USD';
      const defaults: Record<'per_run' | 'credit_bucket' | 'hybrid', HelperManifestPricing> = {
        per_run: {
          model: 'per_run',
          amount_minor: pricing.model === 'per_run' ? pricing.amount_minor : 100,
          currency,
          platform_take_pct: pricing.model === 'per_run' ? pricing.platform_take_pct : 20,
        },
        credit_bucket: {
          model: 'credit_bucket',
          package_minor: 1000,
          credits: 10,
          currency,
        },
        hybrid: {
          model: 'hybrid',
          base_minor: 50,
          per_run_minor: 50,
          currency,
        },
      };
      onChange(defaults[model]);
    },
    [pricing, onChange]
  );

  return (
    <div className="space-y-6">
      <div>
        <h3 className="text-lg font-semibold">Pricing Model</h3>
        <p className="text-sm text-muted-foreground">
          Choose how users will be charged for using your helper.
        </p>
      </div>

      <RadioGroup
        value={pricing.model}
        onValueChange={(v) => handleModelChange(v as 'per_run' | 'credit_bucket' | 'hybrid')}
        className="grid gap-4"
      >
        <PricingModelCard
          value="per_run"
          title="Per Run"
          description="Charge a fixed amount for each execution"
          icon={<DollarSign className="h-5 w-5" />}
          selected={pricing.model === 'per_run'}
        />
        <PricingModelCard
          value="credit_bucket"
          title="Credit Bucket"
          description="Users purchase credit packages upfront"
          icon={<CreditCard className="h-5 w-5" />}
          selected={pricing.model === 'credit_bucket'}
        />
        <PricingModelCard
          value="hybrid"
          title="Hybrid"
          description="Base fee plus per-run charges"
          icon={<Layers className="h-5 w-5" />}
          selected={pricing.model === 'hybrid'}
        />
      </RadioGroup>

      <Separator />

      {/* Model-specific configuration */}
      {pricing.model === 'per_run' && (
        <PerRunConfig pricing={pricing} onChange={onChange} />
      )}
      {pricing.model === 'credit_bucket' && (
        <CreditBucketConfig pricing={pricing} onChange={onChange} />
      )}
      {pricing.model === 'hybrid' && (
        <HybridConfig pricing={pricing} onChange={onChange} />
      )}

      {/* Earnings Preview */}
      <EarningsPreview pricing={pricing} />
    </div>
  );
}

// ============================================================================
// Pricing Model Card
// ============================================================================

interface PricingModelCardProps {
  value: string;
  title: string;
  description: string;
  icon: React.ReactNode;
  selected: boolean;
}

function PricingModelCard({
  value,
  title,
  description,
  icon,
  selected,
}: PricingModelCardProps) {
  return (
    <Label
      htmlFor={`pricing-${value}`}
      className={`flex items-start gap-4 p-4 rounded-lg border cursor-pointer transition-colors ${
        selected
          ? 'border-primary bg-primary/5'
          : 'border-border hover:border-primary/50 hover:bg-muted/50'
      }`}
    >
      <RadioGroupItem value={value} id={`pricing-${value}`} className="mt-1" />
      <div className="flex-1 space-y-1">
        <div className="flex items-center gap-2">
          {icon}
          <span className="font-medium">{title}</span>
        </div>
        <p className="text-sm text-muted-foreground">{description}</p>
      </div>
    </Label>
  );
}

// ============================================================================
// Per-Run Configuration
// ============================================================================

interface PerRunConfigProps {
  pricing: PerRunPricing;
  onChange: (pricing: HelperManifestPricing) => void;
}

function PerRunConfig({ pricing, onChange }: PerRunConfigProps) {
  const amountMinor = pricing.amount_minor;
  const platformTake = pricing.platform_take_pct;

  return (
    <div className="space-y-6">
      <div className="grid gap-6 sm:grid-cols-2">
        <div className="space-y-2">
          <Label htmlFor="price-amount">Price per Run</Label>
          <div className="relative">
            <DollarSign className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
            <Input
              id="price-amount"
              type="number"
              min={0}
              step={0.01}
              value={(amountMinor / 100).toFixed(2)}
              onChange={(e) => {
                const value = parseFloat(e.target.value) || 0;
                onChange({ ...pricing, amount_minor: Math.round(value * 100) });
              }}
              className="pl-9"
            />
          </div>
          <p className="text-xs text-muted-foreground">
            Amount charged per execution (minimum $0.01)
          </p>
        </div>

        <div className="space-y-2">
          <Label htmlFor="platform-take">Platform Fee</Label>
          <div className="relative">
            <Percent className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
            <Input
              id="platform-take"
              type="number"
              min={0}
              max={100}
              value={platformTake}
              onChange={(e) => {
                const value = Math.min(100, Math.max(0, Number(e.target.value) || 0));
                onChange({ ...pricing, platform_take_pct: value });
              }}
              className="pl-9"
            />
          </div>
          <p className="text-xs text-muted-foreground">
            Platform fee percentage (default 20%)
          </p>
        </div>
      </div>
    </div>
  );
}

// ============================================================================
// Credit Bucket Configuration
// ============================================================================

function CreditBucketConfig({
  pricing,
  onChange,
}: {
  pricing: CreditBucketPricing;
  onChange: (pricing: HelperManifestPricing) => void;
}) {
  const packageMinor = pricing.package_minor;
  const credits = pricing.credits;
  const overageMinor = pricing.overage_minor;

  return (
    <div className="space-y-6">
      <div className="grid gap-6 sm:grid-cols-3">
        <div className="space-y-2">
          <Label htmlFor="package-price">Package Price</Label>
          <div className="relative">
            <DollarSign className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
            <Input
              id="package-price"
              type="number"
              min={0}
              step={0.01}
              value={(packageMinor / 100).toFixed(2)}
              onChange={(e) => {
                const value = parseFloat(e.target.value) || 0;
                onChange({ ...pricing, package_minor: Math.round(value * 100) });
              }}
              className="pl-9"
            />
          </div>
        </div>

        <div className="space-y-2">
          <Label htmlFor="credits-count">Credits in Package</Label>
          <Input
            id="credits-count"
            type="number"
            min={1}
            value={credits}
            onChange={(e) => {
              const value = Math.max(1, Number(e.target.value) || 1);
              onChange({ ...pricing, credits: value });
            }}
          />
        </div>

        <div className="space-y-2">
          <Label htmlFor="overage-price">Overage Price (optional)</Label>
          <div className="relative">
            <DollarSign className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
            <Input
              id="overage-price"
              type="number"
              min={0}
              step={0.01}
              value={overageMinor ? (overageMinor / 100).toFixed(2) : ''}
              onChange={(e) => {
                const value = parseFloat(e.target.value);
                onChange({
                  ...pricing,
                  overage_minor: value ? Math.round(value * 100) : undefined,
                });
              }}
              className="pl-9"
              placeholder="Per run after credits"
            />
          </div>
        </div>
      </div>

      <p className="text-sm text-muted-foreground">
        Users will purchase {credits} credits for ${(packageMinor / 100).toFixed(2)}
        {' '}
        (${(packageMinor / credits / 100).toFixed(3)} per credit)
      </p>
    </div>
  );
}

// ============================================================================
// Hybrid Configuration
// ============================================================================

function HybridConfig({
  pricing,
  onChange,
}: {
  pricing: HybridPricing;
  onChange: (pricing: HelperManifestPricing) => void;
}) {
  const baseMinor = pricing.base_minor;
  const perRunMinor = pricing.per_run_minor;

  return (
    <div className="space-y-6">
      <div className="grid gap-6 sm:grid-cols-2">
        <div className="space-y-2">
          <Label htmlFor="base-fee">Base Fee</Label>
          <div className="relative">
            <DollarSign className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
            <Input
              id="base-fee"
              type="number"
              min={0}
              step={0.01}
              value={(baseMinor / 100).toFixed(2)}
              onChange={(e) => {
                const value = parseFloat(e.target.value) || 0;
                onChange({ ...pricing, base_minor: Math.round(value * 100) });
              }}
              className="pl-9"
            />
          </div>
          <p className="text-xs text-muted-foreground">
            Fixed fee charged per session/month
          </p>
        </div>

        <div className="space-y-2">
          <Label htmlFor="per-run-fee">Per Run Fee</Label>
          <div className="relative">
            <DollarSign className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
            <Input
              id="per-run-fee"
              type="number"
              min={0}
              step={0.01}
              value={(perRunMinor / 100).toFixed(2)}
              onChange={(e) => {
                const value = parseFloat(e.target.value) || 0;
                onChange({ ...pricing, per_run_minor: Math.round(value * 100) });
              }}
              className="pl-9"
            />
          </div>
          <p className="text-xs text-muted-foreground">
            Additional fee per execution
          </p>
        </div>
      </div>
    </div>
  );
}

// ============================================================================
// Earnings Preview
// ============================================================================

interface EarningsPreviewProps {
  pricing: HelperManifestPricing;
}

function EarningsPreview({ pricing }: EarningsPreviewProps) {
  let pricePerRun = 0;
  let platformFee = 0;
  let yourEarnings = 0;

  if (pricing.model === 'per_run') {
    pricePerRun = (pricing.amount_minor || 0) / 100;
    platformFee = pricePerRun * ((pricing.platform_take_pct ?? 20) / 100);
    yourEarnings = pricePerRun - platformFee;
  } else if (pricing.model === 'hybrid') {
    pricePerRun = ((pricing.base_minor || 0) + (pricing.per_run_minor || 0)) / 100;
    platformFee = pricePerRun * 0.2; // Default 20%
    yourEarnings = pricePerRun - platformFee;
  } else if (pricing.model === 'credit_bucket') {
    const credits = pricing.credits || 1;
    pricePerRun = (pricing.package_minor || 0) / credits / 100;
    platformFee = pricePerRun * 0.2;
    yourEarnings = pricePerRun - platformFee;
  }

  return (
    <Card className="bg-muted/50">
      <CardHeader className="pb-3">
        <CardTitle className="text-sm">Earnings Preview</CardTitle>
        <CardDescription>Estimated earnings per run</CardDescription>
      </CardHeader>
      <CardContent>
        <div className="grid grid-cols-3 gap-4 text-center">
          <div>
            <p className="text-2xl font-bold">${pricePerRun.toFixed(2)}</p>
            <p className="text-xs text-muted-foreground">Price per run</p>
          </div>
          <div>
            <p className="text-2xl font-bold text-muted-foreground">
              -${platformFee.toFixed(2)}
            </p>
            <p className="text-xs text-muted-foreground">Platform fee</p>
          </div>
          <div>
            <p className="text-2xl font-bold text-primary">
              ${yourEarnings.toFixed(2)}
            </p>
            <p className="text-xs text-muted-foreground">Your earnings</p>
          </div>
        </div>
      </CardContent>
    </Card>
  );
}
