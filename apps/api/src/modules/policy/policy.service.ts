import { Injectable } from '@nestjs/common';

export interface PriceFloorPolicyConfig {
  platformMinUsd: number; // minimum price for platform-hosted runs
  allowZeroOnPlatformHosted: boolean; // (optional) allow $0 with quotas/caps
}

@Injectable()
export class PolicyService {
  private readonly cfg: PriceFloorPolicyConfig = {
    platformMinUsd: Number(process.env.POLICY_PLATFORM_MIN_USD ?? 0.1),
    allowZeroOnPlatformHosted: process.env.POLICY_ALLOW_ZERO_PLATFORM_HOSTED === 'true',
  };

  // Returns the enforced minimum price for this install/helper combination
  getEnforcedMinUsd(args: {
    surface: 'hosted' | 'embed' | 'api' | 'slack';
    resaleMinUsd?: number;
  }): number {
    const resale = args.resaleMinUsd ?? 0;
    if (args.surface === 'hosted') {
      if (resale === 0 && this.cfg.allowZeroOnPlatformHosted) return 0; // allowed by policy (with quotas configured elsewhere)
      return Math.max(this.cfg.platformMinUsd, resale);
    }
    return resale; // other surfaces follow resale min
  }
}

