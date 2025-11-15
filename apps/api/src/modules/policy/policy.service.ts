import { Injectable } from '@nestjs/common';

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

  private get platformMinMinor(): number {
    return Math.round(this.cfg.platformMinUsd * 100);
  }

  // Returns the enforced minimum price (minor units) for this install/helper combination
  getEnforcedMinMinor(args: { surface: PolicySurface; resaleMinMinor?: number }): number {
    const resale = args.resaleMinMinor ?? 0;
    if (args.surface === 'hosted') {
      if (resale === 0 && this.cfg.allowZeroOnPlatformHosted) return 0;
      return Math.max(this.platformMinMinor, resale);
    }
    return resale;
  }
}
