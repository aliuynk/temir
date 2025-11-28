import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { nanoid } from 'nanoid';

import { RunSurface } from '../runs/dto/create-run.dto';
import { HelpersRepository } from '../runs/repositories/helpers.repository';
import { InstallsRepository } from '../runs/repositories/installs.repository';

/**
 * Configuration for auto-install behavior.
 */
export interface AutoInstallConfig {
  /** Whether auto-install is enabled */
  enabled: boolean;
  /** Surfaces to auto-install for (default: ['console']) */
  surfaces: RunSurface[];
  /** 
   * Helper IDs to auto-install. If empty/undefined, uses manifest flag.
   * Use this to restrict which helpers are auto-installed in production.
   */
  helperIds?: string[];
  /**
   * Helper IDs to exclude from auto-install.
   * Takes precedence over helperIds and manifest flag.
   */
  excludeHelperIds?: string[];
  /**
   * Whether to require the manifest `onboarding.auto_install: true` flag.
   * Default: true in production, false in development.
   */
  requireManifestFlag: boolean;
}

/**
 * Manifest onboarding configuration shape.
 */
interface ManifestOnboarding {
  auto_install?: boolean;
  auto_install_surfaces?: string[];
  featured?: boolean;
}

/**
 * TenantInstallService handles automatic installation of helpers for new tenants.
 *
 * When a tenant is created, we auto-install catalog helpers based on:
 * 1. Environment configuration (AUTO_INSTALL_* variables)
 * 2. Helper manifest `onboarding.auto_install` flag
 * 
 * In production, ONLY helpers with `onboarding.auto_install: true` in their
 * manifest will be auto-installed. In development, all helpers are auto-installed
 * by default for convenience.
 * 
 * Configuration is controlled via environment variables:
 * - AUTO_INSTALL_ENABLED: 'true' | 'false' (default: true in dev, false in prod)
 * - AUTO_INSTALL_SURFACES: comma-separated list (default: 'console')
 * - AUTO_INSTALL_HELPER_IDS: comma-separated list (default: all with auto_install flag)
 * - AUTO_INSTALL_EXCLUDE_IDS: comma-separated list (default: none)
 * - AUTO_INSTALL_REQUIRE_MANIFEST_FLAG: 'true' | 'false' (default: true in prod)
 */
@Injectable()
export class TenantInstallService {
  private readonly logger = new Logger(TenantInstallService.name);
  private readonly config: AutoInstallConfig;

  constructor(
    private readonly installsRepo: InstallsRepository,
    private readonly helpersRepo: HelpersRepository,
    private readonly configService: ConfigService,
  ) {
    this.config = this.loadConfig();
    this.logger.log(`Auto-install config: ${JSON.stringify(this.config)}`);
  }

  private loadConfig(): AutoInstallConfig {
    const isProd = process.env.NODE_ENV === 'production';
    
    // In production, auto-install is disabled by default
    // In development, it's enabled for convenience
    const enabledEnv = this.configService.get<string>('AUTO_INSTALL_ENABLED');
    const enabled = enabledEnv !== undefined 
      ? enabledEnv === 'true'
      : !isProd;
    
    const surfacesStr = this.configService.get<string>('AUTO_INSTALL_SURFACES', 'console');
    const surfaces = surfacesStr
      .split(',')
      .map((s) => s.trim() as RunSurface)
      .filter((s) => Object.values(RunSurface).includes(s));

    const helperIdsStr = this.configService.get<string>('AUTO_INSTALL_HELPER_IDS', '');
    const helperIds = helperIdsStr
      ? helperIdsStr.split(',').map((s) => s.trim()).filter(Boolean)
      : undefined;

    const excludeIdsStr = this.configService.get<string>('AUTO_INSTALL_EXCLUDE_IDS', '');
    const excludeHelperIds = excludeIdsStr
      ? excludeIdsStr.split(',').map((s) => s.trim()).filter(Boolean)
      : [];

    // In production, require manifest flag by default
    // In development, install all helpers for convenience
    const requireFlagEnv = this.configService.get<string>('AUTO_INSTALL_REQUIRE_MANIFEST_FLAG');
    const requireManifestFlag = requireFlagEnv !== undefined
      ? requireFlagEnv === 'true'
      : isProd;

    return {
      enabled,
      surfaces: surfaces.length > 0 ? surfaces : [RunSurface.Console],
      helperIds: helperIds?.length ? helperIds : undefined,
      excludeHelperIds,
      requireManifestFlag,
    };
  }

  /**
   * Auto-install catalog helpers for a new tenant based on configuration.
   *
   * Behavior is controlled by environment variables:
   * - AUTO_INSTALL_ENABLED: Enable/disable auto-install
   * - AUTO_INSTALL_SURFACES: Which surfaces to install for
   * - AUTO_INSTALL_HELPER_IDS: Specific helpers to install (or all if empty)
   * - AUTO_INSTALL_EXCLUDE_IDS: Helpers to exclude
   *
   * @param tenantId The newly created tenant ID
   * @returns Array of created install IDs
   */
  async autoInstallCatalogHelpers(tenantId: string): Promise<string[]> {
    if (!this.config.enabled) {
      this.logger.log(`Auto-install disabled, skipping for tenant ${tenantId}`);
      return [];
    }

    try {
      // Get all helpers from the catalog (with manifests for filtering)
      const allHelpers = await this.helpersRepo.listLatest();

      if (allHelpers.length === 0) {
        this.logger.log(`No helpers in catalog to auto-install for tenant ${tenantId}`);
        return [];
      }

      // Filter helpers based on config and manifest flags
      let helpers = allHelpers;

      // If specific helper IDs are configured, only install those
      if (this.config.helperIds?.length) {
        const allowedIds = new Set(this.config.helperIds);
        helpers = helpers.filter((h) => allowedIds.has(h.helperId));
      }

      // Exclude any helpers in the exclude list
      if (this.config.excludeHelperIds?.length) {
        const excludedIds = new Set(this.config.excludeHelperIds);
        helpers = helpers.filter((h) => !excludedIds.has(h.helperId));
      }

      // In production mode (or when flag is required), filter by manifest auto_install flag
      if (this.config.requireManifestFlag) {
        helpers = helpers.filter((h) => {
          const manifest = h.manifest as unknown as { onboarding?: ManifestOnboarding } | undefined;
          return manifest?.onboarding?.auto_install === true;
        });

        this.logger.debug(
          `After manifest flag filter: ${helpers.length} helpers eligible for auto-install`,
        );
      }

      if (helpers.length === 0) {
        this.logger.log(
          `No helpers match auto-install criteria for tenant ${tenantId}`,
        );
        return [];
      }

      const installIds: string[] = [];

      for (const helper of helpers) {
        // Determine surfaces: manifest override > config
        const surfaces = this.getAutoInstallSurfacesFromManifest(helper.manifest);

        for (const surface of surfaces) {
          try {
            // Check if already installed (shouldn't happen for new tenant, but be safe)
            const existing = await this.installsRepo.findByTenantHelperSurface(
              tenantId,
              helper.helperId,
              surface,
            );

            if (existing) {
              this.logger.debug(
                `Helper ${helper.helperId} already installed for ${surface} in tenant ${tenantId}`,
              );
              installIds.push(existing.install_id);
              continue;
            }

            // Create the install
            const installId = `inst_${nanoid(12)}`;
            await this.installsRepo.create({
              installId,
              tenantId,
              helperId: helper.helperId,
              surface,
            });

            installIds.push(installId);
            this.logger.debug(
              `Auto-installed helper ${helper.helperId} for ${surface} in tenant ${tenantId}`,
            );
          } catch (err) {
            // Log but don't fail the entire operation for one helper
            this.logger.warn(
              `Failed to auto-install helper ${helper.helperId} for ${surface} in tenant ${tenantId}: ${err}`,
            );
          }
        }
      }

      this.logger.log(
        `Auto-installed ${installIds.length} helpers for tenant ${tenantId} (surfaces: ${this.config.surfaces.join(', ')})`,
      );

      return installIds;
    } catch (err) {
      this.logger.error(`Failed to auto-install helpers for tenant ${tenantId}: ${err}`);
      // Don't throw - tenant creation should succeed even if auto-install fails
      return [];
    }
  }

  /**
   * Install a specific helper for a tenant on a specific surface.
   *
   * @param tenantId The tenant ID
   * @param helperId The helper ID to install
   * @param surface The surface to install for
   * @returns The created install ID, or existing install ID if already installed
   */
  async installHelper(
    tenantId: string,
    helperId: string,
    surface: RunSurface,
  ): Promise<string> {
    // Check if already installed
    const existing = await this.installsRepo.findByTenantHelperSurface(
      tenantId,
      helperId,
      surface,
    );

    if (existing) {
      return existing.install_id;
    }

    // Create the install
    const installId = `inst_${nanoid(12)}`;
    await this.installsRepo.create({
      installId,
      tenantId,
      helperId,
      surface,
    });

    this.logger.log(
      `Installed helper ${helperId} for tenant ${tenantId} on ${surface}`,
    );

    return installId;
  }

  /**
   * Determine which surfaces should be auto-installed for a helper based on its manifest.
   * Priority:
   * 1) Manifest onboarding.auto_install_surfaces (trusted source)
   * 2) Configured surfaces (AUTO_INSTALL_SURFACES)
   */
  private getAutoInstallSurfacesFromManifest(manifest: unknown): RunSurface[] {
    const typedManifest = manifest as { onboarding?: ManifestOnboarding } | undefined;
    const declared = typedManifest?.onboarding?.auto_install_surfaces ?? [];
    const manifestSurfaces = declared
      .map((s) => s.trim().toLowerCase())
      .filter((s): s is RunSurface => Object.values(RunSurface).includes(s as RunSurface));

    if (manifestSurfaces.length > 0) {
      return manifestSurfaces;
    }

    return this.config.surfaces;
  }

  /**
   * Check if a helper is eligible for auto-install based on manifest.
   */
  async isAutoInstallEligible(helperId: string): Promise<boolean> {
    try {
      const helperVersion = await this.helpersRepo.findLatest(helperId);
      const manifest = helperVersion.manifest as unknown as { onboarding?: ManifestOnboarding } | undefined;
      return manifest?.onboarding?.auto_install === true;
    } catch {
      return false;
    }
  }
}
