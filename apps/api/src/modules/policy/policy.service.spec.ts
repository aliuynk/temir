import type { TestingModule } from '@nestjs/testing';
import { Test } from '@nestjs/testing';
import type { HelperManifest } from '@temir/schemas';

// InstallPricing is defined locally to match the PolicyService expectations
interface InstallPricing {
  mode: 'free' | 'trial' | 'paid';
  paid_price_minor?: number;
  currency: string;
  trial?: {
    runs_limit?: number;
    credits_limit_minor?: number;
    until?: string;
  };
}

import { PolicyService } from './policy.service';

describe('PolicyService', () => {
  let service: PolicyService;

  // Store original env values
  const originalEnv = process.env;

  beforeEach(async () => {
    // Reset environment
    process.env = { ...originalEnv };
    process.env.BILLING_ENABLED = 'true';
    process.env.POLICY_PLATFORM_MIN_USD = '0.10';
    process.env.POLICY_ALLOW_ZERO_PLATFORM_HOSTED = 'false';

    const module: TestingModule = await Test.createTestingModule({
      providers: [PolicyService],
    }).compile();

    service = module.get<PolicyService>(PolicyService);
  });

  afterEach(() => {
    process.env = originalEnv;
  });

  // ─────────────────────────────────────────────────────────────────────────────
  // Helper factories
  // ─────────────────────────────────────────────────────────────────────────────
  const makePerRunPricing = (
    amountMinor: number,
    platformTakePct = 20,
  ): HelperManifest['pricing'] => ({
    model: 'per_run',
    amount_minor: amountMinor,
    currency: 'USD',
    platform_take_pct: platformTakePct,
  });

  const makeHybridPricing = (
    baseMinor: number,
    perRunMinor: number,
  ): HelperManifest['pricing'] => ({
    model: 'hybrid',
    base_minor: baseMinor,
    per_run_minor: perRunMinor,
    currency: 'USD',
  });

  const makeCreditBucketPricing = (
    packageMinor: number,
    credits: number,
    overageMinor?: number,
  ): HelperManifest['pricing'] => ({
    model: 'credit_bucket',
    package_minor: packageMinor,
    credits,
    overage_minor: overageMinor,
    currency: 'USD',
  });

  const makePaidInstallPricing = (paidPriceMinor?: number): InstallPricing => ({
    mode: 'paid',
    paid_price_minor: paidPriceMinor,
    currency: 'USD',
  });

  const makeFreeInstallPricing = (): InstallPricing => ({
    mode: 'free',
    currency: 'USD',
  });

  const makeTrialInstallPricing = (limits?: {
    runsLimit?: number;
    creditsLimitMinor?: number;
    until?: string;
  }): InstallPricing => ({
    mode: 'trial',
    currency: 'USD',
    trial: {
      runs_limit: limits?.runsLimit,
      credits_limit_minor: limits?.creditsLimitMinor,
      until: limits?.until,
    },
  });

  // ─────────────────────────────────────────────────────────────────────────────
  // getEnforcedMinMinor
  // ─────────────────────────────────────────────────────────────────────────────
  describe('getEnforcedMinMinor', () => {
    it('should return platform minimum for hosted surface when resale is 0', () => {
      const result = service.getEnforcedMinMinor({
        surface: 'hosted',
        resaleMinMinor: 0,
      });

      // Platform min is 0.10 USD = 10 cents
      expect(result).toBe(10);
    });

    it('should return resale minimum when higher than platform minimum', () => {
      const result = service.getEnforcedMinMinor({
        surface: 'hosted',
        resaleMinMinor: 50,
      });

      expect(result).toBe(50);
    });

    it('should return platform minimum when higher than resale minimum', () => {
      const result = service.getEnforcedMinMinor({
        surface: 'hosted',
        resaleMinMinor: 5,
      });

      expect(result).toBe(10);
    });

    it('should return 0 for non-hosted surface with no resale minimum', () => {
      const result = service.getEnforcedMinMinor({
        surface: 'api',
        resaleMinMinor: undefined,
      });

      expect(result).toBe(0);
    });

    it('should return resale minimum for non-hosted surface', () => {
      const result = service.getEnforcedMinMinor({
        surface: 'slack',
        resaleMinMinor: 25,
      });

      expect(result).toBe(25);
    });

    it('should allow zero on hosted when policy allows it', async () => {
      // Recreate service with zero allowed
      process.env.POLICY_ALLOW_ZERO_PLATFORM_HOSTED = 'true';
      const module: TestingModule = await Test.createTestingModule({
        providers: [PolicyService],
      }).compile();
      const svc = module.get<PolicyService>(PolicyService);

      const result = svc.getEnforcedMinMinor({
        surface: 'hosted',
        resaleMinMinor: 0,
      });

      expect(result).toBe(0);
    });

    it('should bypass floors when billing is disabled', async () => {
      process.env.BILLING_ENABLED = 'false';
      const module: TestingModule = await Test.createTestingModule({
        providers: [PolicyService],
      }).compile();
      const svc = module.get<PolicyService>(PolicyService);

      const result = svc.getEnforcedMinMinor({
        surface: 'hosted',
        resaleMinMinor: 50,
      });

      expect(result).toBe(0);
    });
  });

  // ─────────────────────────────────────────────────────────────────────────────
  // computeRunPricing - Paid Mode
  // ─────────────────────────────────────────────────────────────────────────────
  describe('computeRunPricing - paid mode', () => {
    it('should force preview runs to free when billing is disabled', async () => {
      process.env.BILLING_ENABLED = 'false';
      const module: TestingModule = await Test.createTestingModule({
        providers: [PolicyService],
      }).compile();
      const svc = module.get<PolicyService>(PolicyService);

      const result = svc.computeRunPricing({
        surface: 'hosted',
        manifestPricing: makePerRunPricing(100),
        resaleMinMinor: 75,
        installPricing: makePaidInstallPricing(150),
      });

      expect(result).toEqual({
        mode: 'free',
        chargedPriceMinor: 0,
        listPriceMinor: 100,
        enforcedMinMinor: 0,
        trialApplied: false,
        trialDeltas: { runsDelta: 0, creditsDeltaMinor: 0 },
      });
    });

    it('should return list price for per_run pricing model', () => {
      const result = service.computeRunPricing({
        surface: 'api',
        manifestPricing: makePerRunPricing(100),
        installPricing: makePaidInstallPricing(),
      });

      expect(result).toEqual({
        mode: 'paid',
        chargedPriceMinor: 100,
        listPriceMinor: 100,
        enforcedMinMinor: 0,
        trialApplied: false,
        trialDeltas: { runsDelta: 0, creditsDeltaMinor: 0 },
      });
    });

    it('should use custom paid_price_minor when provided', () => {
      const result = service.computeRunPricing({
        surface: 'api',
        manifestPricing: makePerRunPricing(100),
        installPricing: makePaidInstallPricing(150),
      });

      expect(result.chargedPriceMinor).toBe(150);
      expect(result.listPriceMinor).toBe(100);
    });

    it('should enforce resale minimum over paid price', () => {
      const result = service.computeRunPricing({
        surface: 'api',
        manifestPricing: makePerRunPricing(50),
        resaleMinMinor: 75,
        installPricing: makePaidInstallPricing(60),
      });

      expect(result.chargedPriceMinor).toBe(75); // Enforced min takes precedence
      expect(result.enforcedMinMinor).toBe(75);
    });

    it('should enforce platform minimum on hosted surface', () => {
      const result = service.computeRunPricing({
        surface: 'hosted',
        manifestPricing: makePerRunPricing(5), // Below platform minimum
        installPricing: makePaidInstallPricing(),
      });

      expect(result.chargedPriceMinor).toBe(10); // Platform minimum
      expect(result.enforcedMinMinor).toBe(10);
    });

    it('should derive list price from hybrid pricing model', () => {
      const result = service.computeRunPricing({
        surface: 'api',
        manifestPricing: makeHybridPricing(100, 25),
        installPricing: makePaidInstallPricing(),
      });

      expect(result.listPriceMinor).toBe(25); // per_run_minor
      expect(result.chargedPriceMinor).toBe(25);
    });

    it('should derive list price from credit_bucket with overage', () => {
      const result = service.computeRunPricing({
        surface: 'api',
        manifestPricing: makeCreditBucketPricing(1000, 100, 15),
        installPricing: makePaidInstallPricing(),
      });

      expect(result.listPriceMinor).toBe(15); // overage_minor
    });

    it('should derive list price from credit_bucket without overage', () => {
      const result = service.computeRunPricing({
        surface: 'api',
        manifestPricing: makeCreditBucketPricing(1000, 100),
        installPricing: makePaidInstallPricing(),
      });

      // package_minor / credits = 1000 / 100 = 10
      expect(result.listPriceMinor).toBe(10);
    });
  });

  // ─────────────────────────────────────────────────────────────────────────────
  // computeRunPricing - Free Mode
  // ─────────────────────────────────────────────────────────────────────────────
  describe('computeRunPricing - free mode', () => {
    it('should charge 0 for free mode on non-hosted surface', () => {
      const result = service.computeRunPricing({
        surface: 'api',
        manifestPricing: makePerRunPricing(100),
        installPricing: makeFreeInstallPricing(),
      });

      expect(result).toEqual({
        mode: 'free',
        chargedPriceMinor: 0,
        listPriceMinor: 100,
        enforcedMinMinor: 0,
        trialApplied: false,
        trialDeltas: { runsDelta: 0, creditsDeltaMinor: 0 },
      });
    });

    it('should fall back to paid mode on hosted when zero not allowed', () => {
      const result = service.computeRunPricing({
        surface: 'hosted',
        manifestPricing: makePerRunPricing(100),
        installPricing: makeFreeInstallPricing(),
      });

      expect(result.mode).toBe('paid');
      expect(result.chargedPriceMinor).toBe(100);
    });

    it('should allow free mode on hosted when policy allows zero', async () => {
      process.env.POLICY_ALLOW_ZERO_PLATFORM_HOSTED = 'true';
      const module: TestingModule = await Test.createTestingModule({
        providers: [PolicyService],
      }).compile();
      const svc = module.get<PolicyService>(PolicyService);

      const result = svc.computeRunPricing({
        surface: 'hosted',
        manifestPricing: makePerRunPricing(100),
        installPricing: makeFreeInstallPricing(),
      });

      expect(result.mode).toBe('free');
      expect(result.chargedPriceMinor).toBe(0);
    });
  });

  // ─────────────────────────────────────────────────────────────────────────────
  // computeRunPricing - Trial Mode
  // ─────────────────────────────────────────────────────────────────────────────
  describe('computeRunPricing - trial mode', () => {
    it('should apply trial when within runs limit', () => {
      const result = service.computeRunPricing({
        surface: 'api',
        manifestPricing: makePerRunPricing(100),
        installPricing: makeTrialInstallPricing({ runsLimit: 10 }),
        trialUsage: { runsUsed: 5, creditsUsedMinor: 0 },
      });

      expect(result).toEqual({
        mode: 'trial',
        chargedPriceMinor: 0,
        listPriceMinor: 100,
        enforcedMinMinor: 0,
        trialApplied: true,
        trialDeltas: { runsDelta: 1, creditsDeltaMinor: 100 },
      });
    });

    it('should not apply trial when runs limit exceeded', () => {
      const result = service.computeRunPricing({
        surface: 'api',
        manifestPricing: makePerRunPricing(100),
        installPricing: makeTrialInstallPricing({ runsLimit: 10 }),
        trialUsage: { runsUsed: 10, creditsUsedMinor: 0 },
      });

      expect(result.mode).toBe('paid');
      expect(result.chargedPriceMinor).toBe(100);
      expect(result.trialApplied).toBe(false);
    });

    it('should apply trial when within credits limit', () => {
      const result = service.computeRunPricing({
        surface: 'api',
        manifestPricing: makePerRunPricing(50),
        installPricing: makeTrialInstallPricing({ creditsLimitMinor: 500 }),
        trialUsage: { runsUsed: 0, creditsUsedMinor: 400 },
      });

      // 400 + 50 = 450 <= 500, so trial applies
      expect(result.mode).toBe('trial');
      expect(result.trialApplied).toBe(true);
      expect(result.trialDeltas.creditsDeltaMinor).toBe(50);
    });

    it('should not apply trial when credits would exceed limit', () => {
      const result = service.computeRunPricing({
        surface: 'api',
        manifestPricing: makePerRunPricing(150),
        installPricing: makeTrialInstallPricing({ creditsLimitMinor: 500 }),
        trialUsage: { runsUsed: 0, creditsUsedMinor: 400 },
      });

      // 400 + 150 = 550 > 500, so trial does not apply
      expect(result.mode).toBe('paid');
      expect(result.chargedPriceMinor).toBe(150);
      expect(result.trialApplied).toBe(false);
    });

    it('should apply trial when within time limit', () => {
      const futureDate = new Date(Date.now() + 86400000).toISOString(); // +1 day
      const result = service.computeRunPricing({
        surface: 'api',
        manifestPricing: makePerRunPricing(100),
        installPricing: makeTrialInstallPricing({ until: futureDate }),
        trialUsage: { runsUsed: 0, creditsUsedMinor: 0 },
      });

      expect(result.mode).toBe('trial');
      expect(result.trialApplied).toBe(true);
    });

    it('should not apply trial when time limit exceeded', () => {
      const pastDate = new Date(Date.now() - 86400000).toISOString(); // -1 day
      const result = service.computeRunPricing({
        surface: 'api',
        manifestPricing: makePerRunPricing(100),
        installPricing: makeTrialInstallPricing({ until: pastDate }),
        trialUsage: { runsUsed: 0, creditsUsedMinor: 0 },
      });

      expect(result.mode).toBe('paid');
      expect(result.trialApplied).toBe(false);
    });

    it('should apply trial only when ALL limits are satisfied', () => {
      const futureDate = new Date(Date.now() + 86400000).toISOString();
      const result = service.computeRunPricing({
        surface: 'api',
        manifestPricing: makePerRunPricing(100),
        installPricing: makeTrialInstallPricing({
          runsLimit: 5,
          creditsLimitMinor: 500,
          until: futureDate,
        }),
        trialUsage: { runsUsed: 3, creditsUsedMinor: 200 },
      });

      expect(result.mode).toBe('trial');
      expect(result.trialApplied).toBe(true);
    });

    it('should not apply trial on hosted when zero not allowed', () => {
      const result = service.computeRunPricing({
        surface: 'hosted',
        manifestPricing: makePerRunPricing(100),
        installPricing: makeTrialInstallPricing({ runsLimit: 10 }),
        trialUsage: { runsUsed: 0, creditsUsedMinor: 0 },
      });

      // Even though within trial limits, hosted surface disallows zero
      expect(result.mode).toBe('paid');
      expect(result.trialApplied).toBe(false);
    });

    it('should apply trial on hosted when zero is allowed', async () => {
      process.env.POLICY_ALLOW_ZERO_PLATFORM_HOSTED = 'true';
      const module: TestingModule = await Test.createTestingModule({
        providers: [PolicyService],
      }).compile();
      const svc = module.get<PolicyService>(PolicyService);

      const result = svc.computeRunPricing({
        surface: 'hosted',
        manifestPricing: makePerRunPricing(100),
        installPricing: makeTrialInstallPricing({ runsLimit: 10 }),
        trialUsage: { runsUsed: 0, creditsUsedMinor: 0 },
      });

      expect(result.mode).toBe('trial');
      expect(result.trialApplied).toBe(true);
    });
  });

  // ─────────────────────────────────────────────────────────────────────────────
  // Edge Cases
  // ─────────────────────────────────────────────────────────────────────────────
  describe('edge cases', () => {
    it('should handle null installPricing gracefully', () => {
      const result = service.computeRunPricing({
        surface: 'api',
        manifestPricing: makePerRunPricing(100),
        installPricing: null,
      });

      expect(result.mode).toBe('paid');
      expect(result.chargedPriceMinor).toBe(100);
    });

    it('should handle undefined installPricing gracefully', () => {
      const result = service.computeRunPricing({
        surface: 'api',
        manifestPricing: makePerRunPricing(100),
        installPricing: undefined,
      });

      expect(result.mode).toBe('paid');
      expect(result.chargedPriceMinor).toBe(100);
    });

    it('should handle credit_bucket with zero credits', () => {
      const result = service.computeRunPricing({
        surface: 'api',
        manifestPricing: makeCreditBucketPricing(1000, 0),
        installPricing: makePaidInstallPricing(),
      });

      // Falls back to package_minor when credits is 0
      expect(result.listPriceMinor).toBe(1000);
    });

    it('should use custom now date for time-based trial checks', () => {
      const futureDate = '2030-12-31T23:59:59Z';
      const customNow = new Date('2030-06-15T12:00:00Z');

      const result = service.computeRunPricing({
        surface: 'api',
        manifestPricing: makePerRunPricing(100),
        installPricing: makeTrialInstallPricing({ until: futureDate }),
        trialUsage: { runsUsed: 0, creditsUsedMinor: 0 },
        now: customNow,
      });

      expect(result.mode).toBe('trial');
      expect(result.trialApplied).toBe(true);
    });
  });
});
