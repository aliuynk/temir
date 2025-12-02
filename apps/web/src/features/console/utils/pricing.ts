import type { Install, InstallPricing } from '../hooks/use-installs';
import type { InstallPricingResponseMode } from '@ac/api-client';

/**
 * Human-readable label for an install pricing mode.
 */
export function formatPricingMode(mode: InstallPricingResponseMode | 'free' | 'trial' | 'paid'): string {
  switch (mode) {
    case 'free':
      return 'Free';
    case 'trial':
      return 'Trial';
    case 'paid':
    default:
      return 'Paid';
  }
}

/**
 * Map an install pricing mode to a badge variant for visual emphasis.
 *
 * - `success`: clearly good / benign (free).
 * - `warning`: requires attention (trial).
 * - `default`: normal paid configuration.
 */
export function getPricingModeVariant(
  mode: InstallPricingResponseMode | 'free' | 'trial' | 'paid',
): 'default' | 'success' | 'warning' {
  switch (mode) {
    case 'free':
      return 'success';
    case 'trial':
      return 'warning';
    case 'paid':
    default:
      return 'default';
  }
}

export interface TrialProgress {
  runsPercent?: number;
  creditsPercent?: number;
}

/**
 * Calculate trial usage progress percentages based on pricing configuration and usage.
 */
export function calculateTrialProgress(
  usage: Install['trialUsage'],
  pricing: InstallPricing | undefined,
): TrialProgress {
  if (!usage || !pricing?.trial) {
    return {};
  }

  const result: TrialProgress = {};

  if (pricing.trial.runsLimit && pricing.trial.runsLimit > 0 && usage.runsUsed !== undefined) {
    result.runsPercent = Math.min(
      100,
      (usage.runsUsed / pricing.trial.runsLimit) * 100,
    );
  }

  if (
    pricing.trial.creditsLimitMinor &&
    pricing.trial.creditsLimitMinor > 0 &&
    usage.creditsUsedMinor !== undefined
  ) {
    result.creditsPercent = Math.min(
      100,
      (usage.creditsUsedMinor / pricing.trial.creditsLimitMinor) * 100,
    );
  }

  return result;
}
