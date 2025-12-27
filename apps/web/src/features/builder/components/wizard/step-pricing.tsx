'use client';

import type { HelperManifestPricing } from '@temir/api-client';
import { useEffect } from 'react';

import { useBuilderStore } from '@/stores/builder-store';

import { PricingEditor } from '../manifest-editor/pricing-editor';

/**
 * Step: Pricing
 *
 * Configure pricing for the helper.
 */

export function StepPricing() {
  const { draft, updateDraft, markStepComplete } = useBuilderStore();

  const pricing = (draft.pricing as HelperManifestPricing) || {
    model: 'per_run',
    amount_minor: 100,
    currency: 'USD',
    platform_take_pct: 20,
  };

  // Mark as complete when pricing is configured
  useEffect(() => {
    if (pricing.model) {
      markStepComplete('pricing');
    }
  }, [pricing.model, markStepComplete]);

  const handlePricingChange = (newPricing: HelperManifestPricing) => {
    updateDraft({ pricing: newPricing });
  };

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-xl font-semibold">Pricing</h2>
        <p className="text-muted-foreground">
          Set up how users will be charged for using your helper.
        </p>
      </div>

      <PricingEditor pricing={pricing} onChange={handlePricingChange} />
    </div>
  );
}
