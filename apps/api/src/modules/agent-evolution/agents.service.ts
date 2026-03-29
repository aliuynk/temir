import { Injectable } from '@nestjs/common';
import { InstallPricingSchema, type HelperManifest, type InstallPricing } from '@temir/schemas';

import { PolicyService } from '../policy/policy.service';
import { RunSurface } from '../runs/dto/create-run.dto';
import { HelpersRepository, type HelperVersionRecord } from '../runs/repositories/helpers.repository';
import type { InstallWithHelper } from '../runs/repositories/installs.repository';
import { InstallsRepository } from '../runs/repositories/installs.repository';
import {
  compareHelperDiscoveryResults,
  matchesHelperDiscoveryFilters,
  type HelperDiscoveryFilters,
} from '../catalog/helper-discovery.util';

export interface DiscoverAgentsFilters extends HelperDiscoveryFilters {
  tenantId: string;
  callerHelperId?: string;
  budgetMaxMinor?: number;
  surface?: RunSurface;
}

export interface DiscoveredAgent {
  helperId: string;
  version: string;
  installId: string;
  surface: RunSurface;
  callable: boolean;
  agentic: boolean;
  protocols: string[];
  estimatedCostMinor: number;
  currency: string;
  manifest: HelperManifest;
  createdAt: string;
}

@Injectable()
export class AgentsService {
  constructor(
    private readonly installsRepo: InstallsRepository,
    private readonly helpersRepo: HelpersRepository,
    private readonly policy: PolicyService,
  ) {}

  async discover(filters: DiscoverAgentsFilters): Promise<{ helpers: DiscoveredAgent[] }> {
    const surface = filters.surface ?? RunSurface.Api;
    const delegationContext = filters.callerHelperId
      ? await this.loadDelegationContext(filters.callerHelperId, filters.tenantId)
      : null;

    const installs = await this.installsRepo.findByTenantId(filters.tenantId, { surface });
    const helperVersions = await Promise.all(
      installs.map(async (install) => ({
        install,
        helper: await this.helpersRepo
          .findLatestAccessible(install.helper_id, filters.tenantId)
          .catch(() => null),
      })),
    );

    const discovered = helperVersions
      .filter((entry): entry is { install: InstallWithHelper; helper: HelperVersionRecord } =>
        Boolean(entry.helper),
      )
      .filter(({ helper }) => this.isCallable(helper))
      .filter(({ helper }) => this.matchesDelegationPolicy(helper, delegationContext))
      .filter(({ helper }) => matchesHelperDiscoveryFilters(helper, { ...filters, surface }))
      .sort((left, right) => compareHelperDiscoveryResults(left.helper, right.helper, filters.q))
      .map(({ install, helper }) => this.toDiscoveredAgent(install, helper))
      .filter((helper) =>
        filters.budgetMaxMinor === undefined
          ? true
          : helper.estimatedCostMinor <= filters.budgetMaxMinor,
      )
      .slice(0, filters.limit ?? helperVersions.length);

    return { helpers: discovered };
  }

  private isCallable(helper: HelperVersionRecord): boolean {
    return helper.manifest.agent?.callable ?? true;
  }

  private async loadDelegationContext(callerHelperId: string, tenantId: string) {
    const caller = await this.helpersRepo.findLatestAccessible(callerHelperId, tenantId);
    const policy = caller.manifest.agent?.delegation;

    if (!policy?.enabled) {
      return {
        enabled: false,
        runtimeDiscovery: false,
        allowedHelpers: new Set<string>(),
        allowedCategories: new Set<string>(),
      };
    }

    return {
      enabled: true,
      runtimeDiscovery: policy.runtime_discovery ?? false,
      allowedHelpers: new Set(policy.allowed_helpers ?? []),
      allowedCategories: new Set((policy.allowed_categories ?? []).map((value) => value.toLowerCase())),
    };
  }

  private matchesDelegationPolicy(
    helper: HelperVersionRecord,
    delegationContext: {
      enabled: boolean;
      runtimeDiscovery: boolean;
      allowedHelpers: Set<string>;
      allowedCategories: Set<string>;
    } | null,
  ): boolean {
    if (!delegationContext) {
      return true;
    }

    if (!delegationContext.enabled) {
      return false;
    }

    if (delegationContext.allowedHelpers.has(helper.helperId)) {
      return true;
    }

    if (!delegationContext.runtimeDiscovery || delegationContext.allowedCategories.size === 0) {
      return false;
    }

    return (helper.manifest.categories ?? []).some((category) =>
      delegationContext.allowedCategories.has(category.toLowerCase()),
    );
  }

  private toDiscoveredAgent(
    install: InstallWithHelper,
    helper: HelperVersionRecord,
  ): DiscoveredAgent {
    const pricing = this.parseInstallPricing(install.install_pricing);
    const trialUsage = {
      runsUsed: install.trial_runs_used ?? 0,
      creditsUsedMinor: install.trial_credits_used_minor ?? 0,
    };
    const computedPricing = this.policy.computeRunPricing({
      surface: install.surface,
      manifestPricing: helper.manifest.pricing,
      installPricing: pricing,
      trialUsage,
      hostProfile: helper.manifest.host_requirements.profile ?? null,
    });

    return {
      helperId: helper.helperId,
      version: helper.version,
      installId: install.install_id,
      surface: install.surface,
      callable: helper.manifest.agent?.callable ?? true,
      agentic: helper.manifest.agent?.agentic ?? false,
      protocols: helper.manifest.agent?.protocols ?? ['structured'],
      estimatedCostMinor: computedPricing.chargedPriceMinor,
      currency: pricing?.currency ?? helper.manifest.pricing.currency ?? 'USD',
      manifest: helper.manifest,
      createdAt: helper.createdAt?.toISOString() ?? new Date().toISOString(),
    };
  }

  private parseInstallPricing(raw: unknown): InstallPricing | null {
    const parsed = InstallPricingSchema.safeParse(raw ?? {});
    if (parsed.success) {
      return parsed.data;
    }
    return null;
  }
}
