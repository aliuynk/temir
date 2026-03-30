import { Injectable } from '@nestjs/common';
import type { HelperManifest, InstallPricing } from '@temir/schemas';

export interface PriceFloorPolicyConfig {
  platformMinUsd: number; // minimum price for platform-hosted runs
  allowZeroOnPlatformHosted: boolean; // (optional) allow $0 with quotas/caps
}

export type PolicySurface = 'hosted' | 'embed' | 'api' | 'slack' | 'console';

@Injectable()
export class PolicyService {
  private readonly cfg: PriceFloorPolicyConfig = {
    platformMinUsd: Number(process.env.POLICY_PLATFORM_MIN_USD ?? 0.1),
    allowZeroOnPlatformHosted: process.env.POLICY_ALLOW_ZERO_PLATFORM_HOSTED === 'true',
  };
  private readonly billingEnabled = process.env.BILLING_ENABLED !== 'false';

  private readonly containerProfileFloorsMinor: Record<string, number> = {
    container_small: Number(process.env.POLICY_PLATFORM_FLOOR_CONTAINER_SMALL_MINOR ?? 0),
    container_medium: Number(process.env.POLICY_PLATFORM_FLOOR_CONTAINER_MEDIUM_MINOR ?? 0),
    container_large: Number(process.env.POLICY_PLATFORM_FLOOR_CONTAINER_LARGE_MINOR ?? 0),
    job_medium: Number(process.env.POLICY_PLATFORM_FLOOR_CONTAINER_JOB_MEDIUM_MINOR ?? 0),
  };

  private get platformMinMinor(): number {
    return Math.round(this.cfg.platformMinUsd * 100);
  }

  isBillingEnabled(): boolean {
    return this.billingEnabled;
  }

  // Returns the enforced minimum price (minor units) for this install/helper combination
  getEnforcedMinMinor(args: { surface: PolicySurface; resaleMinMinor?: number }): number {
    if (!this.billingEnabled) {
      return 0;
    }
    const resale = args.resaleMinMinor ?? 0;
    if (args.surface === 'hosted') {
      if (resale === 0 && this.cfg.allowZeroOnPlatformHosted) return 0;
      return Math.max(this.platformMinMinor, resale);
    }
    return resale;
  }

  /**
   * Compute charged price and pricing mode for a run.
   *
   * - listPriceMinor: derived from manifest.pricing (per_run / hybrid / credit_bucket)
   * - enforcedMinMinor: max(builder resale floor, platform floor)
   * - chargedPriceMinor: what we will actually charge (0 for free/trial; >= floor for paid)
   */
  computeRunPricing(input: {
    surface: PolicySurface;
    manifestPricing: HelperManifest['pricing'];
    resaleMinMinor?: number;
    installPricing?: InstallPricing | null;
    trialUsage?: { runsUsed: number; creditsUsedMinor: number };
    now?: Date;
    hostProfile?: string | null;
  }): {
    mode: 'free' | 'trial' | 'paid';
    chargedPriceMinor: number;
    listPriceMinor: number;
    enforcedMinMinor: number;
    trialApplied: boolean;
    trialDeltas: { runsDelta: number; creditsDeltaMinor: number };
  } {
    const now = input.now ?? new Date();
    const installPricing = input.installPricing ?? { mode: 'paid', currency: 'USD' };
    const mode = installPricing.mode ?? 'paid';
    const listPriceMinor = this.deriveListPriceMinor(input.manifestPricing);

    if (!this.billingEnabled) {
      return {
        mode: 'free',
        chargedPriceMinor: 0,
        listPriceMinor,
        enforcedMinMinor: 0,
        trialApplied: false,
        trialDeltas: { runsDelta: 0, creditsDeltaMinor: 0 },
      };
    }

    const platformMinMinor = this.resolvePlatformMinMinor(input.surface, input.hostProfile ?? null);
    const enforcedMinMinor = Math.max(input.resaleMinMinor ?? 0, platformMinMinor);

    const defaultResult = {
      mode: 'paid' as const,
      chargedPriceMinor: Math.max(
        installPricing.paid_price_minor ?? listPriceMinor,
        enforcedMinMinor,
      ),
      listPriceMinor,
      enforcedMinMinor,
      trialApplied: false,
      trialDeltas: { runsDelta: 0, creditsDeltaMinor: 0 },
    };

    // Free mode
    if (mode === 'free') {
      if (this.disallowZeroForSurface(input.surface)) {
        return defaultResult;
      }
      return {
        mode: 'free',
        chargedPriceMinor: 0,
        listPriceMinor,
        enforcedMinMinor,
        trialApplied: false,
        trialDeltas: { runsDelta: 0, creditsDeltaMinor: 0 },
      };
    }

    // Trial mode
    if (mode === 'trial') {
      const trial = installPricing.trial ?? {};
      const usage = input.trialUsage ?? { runsUsed: 0, creditsUsedMinor: 0 };

      const withinRuns =
        typeof trial.runs_limit === 'number' ? usage.runsUsed < trial.runs_limit : true;
      const withinCredits =
        typeof trial.credits_limit_minor === 'number'
          ? usage.creditsUsedMinor + listPriceMinor <= trial.credits_limit_minor
          : true;
      const withinTime =
        trial.until != null ? now.getTime() <= new Date(trial.until).getTime() : true;

      const eligible =
        withinRuns && withinCredits && withinTime && !this.disallowZeroForSurface(input.surface);

      if (eligible) {
        return {
          mode: 'trial',
          chargedPriceMinor: 0,
          listPriceMinor,
          enforcedMinMinor,
          trialApplied: true,
          trialDeltas: {
            runsDelta: withinRuns ? 1 : 0,
            creditsDeltaMinor: withinCredits ? listPriceMinor : 0,
          },
        };
      }
    }

    // Paid (default) path
    return defaultResult;
  }

  private deriveListPriceMinor(pricing: HelperManifest['pricing']): number {
    switch (pricing.model) {
      case 'per_run':
        return pricing.amount_minor;
      case 'hybrid':
        return pricing.per_run_minor;
      case 'credit_bucket':
        if (pricing.overage_minor) return pricing.overage_minor;
        if (pricing.credits > 0) {
          return Math.max(Math.ceil(pricing.package_minor / pricing.credits), 1);
        }
        return pricing.package_minor;
      default:
        return 0;
    }
  }

  private disallowZeroForSurface(surface: PolicySurface): boolean {
    return surface === 'hosted' && !this.cfg.allowZeroOnPlatformHosted;
  }

  private resolvePlatformMinMinor(surface: PolicySurface, hostProfile: string | null): number {
    if (hostProfile && this.containerProfileFloorsMinor[hostProfile] != null) {
      return Math.max(this.containerProfileFloorsMinor[hostProfile] ?? 0, 0);
    }
    if (surface === 'hosted') {
      return Math.max(this.platformMinMinor, 0);
    }
    return 0;
  }
}
