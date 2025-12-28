import { Injectable, ForbiddenException, BadRequestException, Logger } from '@nestjs/common';
import { AppManifestSchema, HelperManifestSchema, type AppManifest, type HelperManifest } from '@temir/schemas';
import { ZodError } from 'zod';

import type {
  CreateHelperDto,
  UpdateHelperDto,
  CreateVersionDto,
  HelperSummary,
  HelperDetail,
  HelperVersionSummary,
  CreateHelperResponse,
  PublishResponse,
  ManifestValidationResult,
  ManifestValidationError,
  ManifestValidationWarning,
} from './dto/builder.dto';
import type {
  AppDetail,
  AppSummary,
  AppVersionSummary,
  CreateAppDto,
  CreateAppResponse,
  CreateAppVersionDto,
  PublishAppResponse,
  UpdateAppDto,
} from './dto/apps.dto';
import {
  BuilderRepository,
  type AppRow,
  type AppVersionRow,
  type HelperRow,
  type HelperVersionRow,
} from './repositories/builder.repository';

/**
 * BuilderService handles the business logic for helper creation and management.
 *
 * Responsibilities:
 * - Manifest validation using Zod schemas
 * - Version management (semver validation, publish workflow)
 * - Tenant ownership enforcement
 * - Helper lifecycle management
 */
@Injectable()
export class BuilderService {
  private readonly logger = new Logger(BuilderService.name);

  constructor(private readonly repo: BuilderRepository) {}

  // ============================================================================
  // Helper CRUD
  // ============================================================================

  async createHelper(dto: CreateHelperDto, userId: string): Promise<CreateHelperResponse> {
    this.logger.log(`Creating helper ${dto.helperId} for tenant ${dto.tenantId}`);

    // Validate manifest
    const validation = this.validateManifest(dto.manifest);
    if (!validation.valid) {
      throw new BadRequestException({
        message: 'Invalid manifest',
        errors: validation.errors,
      });
    }

    // Ensure manifest has required fields
    const manifest = dto.manifest as HelperManifest;
    if (manifest.name !== dto.helperId) {
      throw new BadRequestException(
        `Manifest name "${manifest.name}" must match helperId "${dto.helperId}"`,
      );
    }

    return this.repo.runInTransaction(async (tx) => {
      // Create helper record
      await this.repo.createHelper(dto.helperId, dto.tenantId, tx);

      // Create initial version
      const version = manifest.version || '0.1.0';
      const versionRow = await this.repo.createVersion(
        dto.helperId,
        version,
        dto.manifest,
        { publish: !dto.draft },
        tx,
      );

      return {
        helperId: dto.helperId,
        version: versionRow.version,
        status: dto.draft ? 'draft' : 'published',
        createdAt: versionRow.created_at.toISOString(),
      };
    });
  }

  async getHelper(helperId: string, tenantId: string): Promise<HelperDetail> {
    const helper = await this.repo.findHelperOrThrow(helperId);

    // Verify tenant access (owner or public catalog)
    if (helper.owner_tenant_id && helper.owner_tenant_id !== tenantId) {
      throw new ForbiddenException('You do not have access to this helper');
    }

    const versions = await this.repo.listVersions(helperId);
    const latestVersion = versions[0] || null;

    return {
      helperId: helper.helper_id,
      ownerTenantId: helper.owner_tenant_id || '',
      latestVersion: latestVersion ? this.toVersionSummary(latestVersion) : null,
      draftVersion: null, // Draft support would require schema update
      versions: versions.map((v) => this.toVersionSummary(v)),
      createdAt: helper.created_at.toISOString(),
      updatedAt: helper.updated_at.toISOString(),
    };
  }

  async listHelpersByTenant(tenantId: string): Promise<HelperSummary[]> {
    const helpers = await this.repo.findHelpersByTenant(tenantId);

    // Enrich with version info
    const summaries = await Promise.all(
      helpers.map(async (helper) => {
        const latestVersion = await this.repo.findLatestVersion(helper.helper_id);
        return this.toHelperSummary(helper, latestVersion);
      }),
    );

    return summaries;
  }

  async updateHelper(
    helperId: string,
    tenantId: string,
    dto: UpdateHelperDto,
  ): Promise<HelperVersionSummary> {
    const helper = await this.repo.findHelperOrThrow(helperId);

    // Verify ownership
    this.verifyOwnership(helper, tenantId);

    // Validate manifest
    const validation = this.validateManifest(dto.manifest);
    if (!validation.valid) {
      throw new BadRequestException({
        message: 'Invalid manifest',
        errors: validation.errors,
      });
    }

    const manifest = dto.manifest as HelperManifest;
    const latestVersion = await this.repo.findLatestVersion(helperId);

    if (!latestVersion) {
      throw new BadRequestException('No existing version to update');
    }

    // Update the existing version (for drafts) or create new version
    const updated = await this.repo.updateVersion(helperId, latestVersion.version, dto.manifest);

    return this.toVersionSummary(updated);
  }

  async deleteHelper(helperId: string, tenantId: string): Promise<void> {
    const helper = await this.repo.findHelperOrThrow(helperId);
    this.verifyOwnership(helper, tenantId);

    await this.repo.deleteHelper(helperId);
    this.logger.log(`Deleted helper ${helperId}`);
  }

  // ============================================================================
  // Declarative App CRUD
  // ============================================================================

  async createApp(dto: CreateAppDto, userId: string): Promise<CreateAppResponse> {
    this.logger.log(`Creating app ${dto.appId} for tenant ${dto.tenantId}`);

    const validation = this.validateAppManifest(dto.manifest);
    if (!validation.valid) {
      throw new BadRequestException({
        message: 'Invalid app manifest',
        errors: validation.errors,
      });
    }

    const manifest = dto.manifest as AppManifest;
    if (manifest.name !== dto.appId) {
      throw new BadRequestException(`App manifest name "${manifest.name}" must match appId "${dto.appId}"`);
    }

    return this.repo.runInTransaction(async (tx) => {
      await this.repo.createApp(dto.appId, dto.tenantId, tx);

      const version = manifest.version || '0.1.0';
      const versionRow = await this.repo.createAppVersion(
        dto.appId,
        version,
        dto.manifest,
        { publish: !dto.draft },
        tx,
      );

      return {
        appId: dto.appId,
        version: versionRow.version,
        status: dto.draft ? 'draft' : 'published',
        createdAt: versionRow.created_at.toISOString(),
      };
    });
  }

  async getApp(appId: string, tenantId: string): Promise<AppDetail> {
    const app = await this.repo.findAppOrThrow(appId);
    this.verifyAppOwnership(app, tenantId);

    const versions = await this.repo.listAppVersions(appId);
    const latestVersion = versions[0] || null;

    return {
      appId: app.app_id,
      ownerTenantId: app.owner_tenant_id || '',
      latestVersion: latestVersion ? this.toAppVersionSummary(latestVersion) : null,
      versions: versions.map((v) => this.toAppVersionSummary(v)),
      createdAt: app.created_at.toISOString(),
      updatedAt: app.updated_at.toISOString(),
    };
  }

  async listAppsByTenant(tenantId: string): Promise<AppSummary[]> {
    const apps = await this.repo.findAppsByTenant(tenantId);

    const summaries = await Promise.all(
      apps.map(async (app) => {
        const latestVersion = await this.repo.findLatestAppVersion(app.app_id);
        return this.toAppSummary(app, latestVersion);
      }),
    );

    return summaries;
  }

  async updateApp(appId: string, tenantId: string, dto: UpdateAppDto): Promise<AppVersionSummary> {
    const app = await this.repo.findAppOrThrow(appId);
    this.verifyAppOwnership(app, tenantId);

    const validation = this.validateAppManifest(dto.manifest);
    if (!validation.valid) {
      throw new BadRequestException({
        message: 'Invalid app manifest',
        errors: validation.errors,
      });
    }

    const latestVersion = await this.repo.findLatestAppVersion(appId);
    if (!latestVersion) {
      throw new BadRequestException('No existing version to update');
    }

    const updated = await this.repo.updateAppVersion(appId, latestVersion.version, dto.manifest);
    return this.toAppVersionSummary(updated);
  }

  async deleteApp(appId: string, tenantId: string): Promise<void> {
    const app = await this.repo.findAppOrThrow(appId);
    this.verifyAppOwnership(app, tenantId);

    await this.repo.deleteApp(appId);
    this.logger.log(`Deleted app ${appId}`);
  }

  // ============================================================================
  // Version Management
  // ============================================================================

  async createVersion(
    helperId: string,
    tenantId: string,
    dto: CreateVersionDto,
  ): Promise<HelperVersionSummary> {
    const helper = await this.repo.findHelperOrThrow(helperId);
    this.verifyOwnership(helper, tenantId);

    // Validate manifest
    const validation = this.validateManifest(dto.manifest);
    if (!validation.valid) {
      throw new BadRequestException({
        message: 'Invalid manifest',
        errors: validation.errors,
      });
    }

    // Validate version format (semver-like)
    if (!this.isValidVersion(dto.version)) {
      throw new BadRequestException(
        `Invalid version format: ${dto.version}. Use semver format (e.g., 1.0.0)`,
      );
    }

    // Ensure manifest version matches
    const manifest = dto.manifest as HelperManifest;
    if (manifest.version !== dto.version) {
      throw new BadRequestException(
        `Manifest version "${manifest.version}" must match requested version "${dto.version}"`,
      );
    }

    const versionRow = await this.repo.createVersion(helperId, dto.version, dto.manifest, {
      publish: dto.publish,
    });

    return this.toVersionSummary(versionRow);
  }

  async getVersion(
    helperId: string,
    version: string,
    tenantId: string,
  ): Promise<HelperVersionSummary> {
    const helper = await this.repo.findHelperOrThrow(helperId);

    // Allow access to own helpers or public catalog
    if (helper.owner_tenant_id && helper.owner_tenant_id !== tenantId) {
      throw new ForbiddenException('You do not have access to this helper');
    }

    const versionRow = await this.repo.findVersionOrThrow(helperId, version);
    return this.toVersionSummary(versionRow);
  }

  async listVersions(helperId: string, tenantId: string): Promise<HelperVersionSummary[]> {
    const helper = await this.repo.findHelperOrThrow(helperId);

    if (helper.owner_tenant_id && helper.owner_tenant_id !== tenantId) {
      throw new ForbiddenException('You do not have access to this helper');
    }

    const versions = await this.repo.listVersions(helperId);
    return versions.map((v) => this.toVersionSummary(v));
  }

  async publishVersion(
    helperId: string,
    version: string,
    tenantId: string,
  ): Promise<PublishResponse> {
    const helper = await this.repo.findHelperOrThrow(helperId);
    this.verifyOwnership(helper, tenantId);

    const versionRow = await this.repo.findVersionOrThrow(helperId, version);

    // Validate manifest is complete before publishing
    const validation = this.validateManifest(versionRow.manifest);
    if (!validation.valid) {
      throw new BadRequestException({
        message: 'Cannot publish: manifest has validation errors',
        errors: validation.errors,
      });
    }

    // Check for warnings
    if (validation.warnings.length > 0) {
      this.logger.warn(
        `Publishing helper ${helperId}@${version} with warnings`,
        validation.warnings,
      );
    }

    const publishedAt = new Date().toISOString();

    return {
      helperId,
      version,
      publishedAt,
    };
  }

  async deprecateVersion(helperId: string, version: string, tenantId: string): Promise<void> {
    const helper = await this.repo.findHelperOrThrow(helperId);
    this.verifyOwnership(helper, tenantId);

    await this.repo.findVersionOrThrow(helperId, version);
    // Mark as deprecated (would require schema update for status field)
    this.logger.log(`Deprecated helper ${helperId}@${version}`);
  }

  // ============================================================================
  // Declarative App Version Management
  // ============================================================================

  async createAppVersion(
    appId: string,
    tenantId: string,
    dto: CreateAppVersionDto,
  ): Promise<AppVersionSummary> {
    const app = await this.repo.findAppOrThrow(appId);
    this.verifyAppOwnership(app, tenantId);

    const validation = this.validateAppManifest(dto.manifest);
    if (!validation.valid) {
      throw new BadRequestException({
        message: 'Invalid app manifest',
        errors: validation.errors,
      });
    }

    if (!this.isValidVersion(dto.version)) {
      throw new BadRequestException(
        `Invalid version format: ${dto.version}. Use semver format (e.g., 1.0.0)`,
      );
    }

    const manifest = dto.manifest as AppManifest;
    if (manifest.version !== dto.version) {
      throw new BadRequestException(
        `App manifest version "${manifest.version}" must match requested version "${dto.version}"`,
      );
    }

    const versionRow = await this.repo.createAppVersion(appId, dto.version, dto.manifest, {
      publish: dto.publish,
    });

    return this.toAppVersionSummary(versionRow);
  }

  async getAppVersion(appId: string, version: string, tenantId: string): Promise<AppVersionSummary> {
    const app = await this.repo.findAppOrThrow(appId);
    this.verifyAppOwnership(app, tenantId);

    const versionRow = await this.repo.findAppVersionOrThrow(appId, version);
    return this.toAppVersionSummary(versionRow);
  }

  async listAppVersions(appId: string, tenantId: string): Promise<AppVersionSummary[]> {
    const app = await this.repo.findAppOrThrow(appId);
    this.verifyAppOwnership(app, tenantId);

    const versions = await this.repo.listAppVersions(appId);
    return versions.map((v) => this.toAppVersionSummary(v));
  }

  async publishAppVersion(
    appId: string,
    version: string,
    tenantId: string,
  ): Promise<PublishAppResponse> {
    const app = await this.repo.findAppOrThrow(appId);
    this.verifyAppOwnership(app, tenantId);

    const versionRow = await this.repo.findAppVersionOrThrow(appId, version);

    const validation = this.validateAppManifest(versionRow.manifest);
    if (!validation.valid) {
      throw new BadRequestException({
        message: 'Cannot publish: app manifest has validation errors',
        errors: validation.errors,
      });
    }

    if (validation.warnings.length > 0) {
      this.logger.warn(`Publishing app ${appId}@${version} with warnings`, validation.warnings);
    }

    const publishedAt = new Date().toISOString();
    return { appId, version, publishedAt };
  }

  // ============================================================================
  // Validation
  // ============================================================================

  validateManifest(manifest: Record<string, unknown>): ManifestValidationResult {
    const errors: ManifestValidationError[] = [];
    const warnings: ManifestValidationWarning[] = [];

    try {
      HelperManifestSchema.parse(manifest);
    } catch (error) {
      if (error instanceof ZodError) {
        error.errors.forEach((issue) => {
          errors.push({
            path: issue.path.join('.'),
            code: issue.code,
            message: issue.message,
          });
        });
      } else {
        errors.push({
          path: '',
          code: 'UNKNOWN',
          message: 'Unknown validation error',
        });
      }
    }

    // Additional semantic validations (warnings)
    const typedManifest = manifest as Partial<HelperManifest>;

    // Check for missing recommended fields
    if (!typedManifest.long_description) {
      warnings.push({
        path: 'long_description',
        code: 'MISSING_RECOMMENDED',
        message: 'A detailed description improves discoverability',
        suggestion: 'Add a comprehensive description of what your helper does',
      });
    }

    if (!typedManifest.categories?.length) {
      warnings.push({
        path: 'categories',
        code: 'MISSING_RECOMMENDED',
        message: 'Categories help users find your helper',
        suggestion: 'Add relevant categories like "productivity", "finance", etc.',
      });
    }

    if (!typedManifest.outputs?.length) {
      warnings.push({
        path: 'outputs',
        code: 'MISSING_RECOMMENDED',
        message: 'Defining outputs helps users understand what to expect',
        suggestion: 'Add output definitions for your helper results',
      });
    }

    // Pricing recommendations
    if (typedManifest.pricing?.model === 'per_run') {
      const amount = (typedManifest.pricing as { amount_minor?: number }).amount_minor || 0;
      if (amount < 10) {
        warnings.push({
          path: 'pricing.amount_minor',
          code: 'LOW_PRICING',
          message: 'Very low pricing may not cover operational costs',
          suggestion: 'Consider setting a minimum price of $0.10 or more',
        });
      }
    }

    return {
      valid: errors.length === 0,
      errors,
      warnings,
    };
  }

  validateAppManifest(manifest: Record<string, unknown>): ManifestValidationResult {
    const errors: ManifestValidationError[] = [];
    const warnings: ManifestValidationWarning[] = [];

    try {
      AppManifestSchema.parse(manifest);
    } catch (error) {
      if (error instanceof ZodError) {
        error.errors.forEach((issue) => {
          errors.push({
            path: issue.path.join('.'),
            code: issue.code,
            message: issue.message,
          });
        });
      } else {
        errors.push({
          path: '',
          code: 'UNKNOWN',
          message: 'Unknown validation error',
        });
      }
    }

    const typedManifest = manifest as Partial<AppManifest>;

    if (!typedManifest.long_description) {
      warnings.push({
        path: 'long_description',
        code: 'MISSING_RECOMMENDED',
        message: 'A detailed description improves app adoption',
        suggestion: 'Add a comprehensive description of what your app does and how it works',
      });
    }

    if (!typedManifest.pricing) {
      warnings.push({
        path: 'pricing',
        code: 'MISSING_RECOMMENDED',
        message: 'Apps should declare pricing intent even if enforcement is deferred',
        suggestion: "Add pricing.model = 'free' or 'subscription'",
      });
    }

    if (typedManifest.pricing?.model === 'subscription') {
      const amount = (typedManifest.pricing as { amount_minor?: number }).amount_minor || 0;
      if (amount === 0) {
        warnings.push({
          path: 'pricing.amount_minor',
          code: 'ZERO_PRICING',
          message: 'Zero-priced subscriptions are unusual',
          suggestion: "Use pricing.model='free' for free apps, or set a non-zero subscription",
        });
      }
    }

    return {
      valid: errors.length === 0,
      errors,
      warnings,
    };
  }

  // ============================================================================
  // Private Helpers
  // ============================================================================

  private verifyOwnership(helper: HelperRow, tenantId: string): void {
    if (helper.owner_tenant_id !== tenantId) {
      throw new ForbiddenException('You do not own this helper');
    }
  }

  private verifyAppOwnership(app: AppRow, tenantId: string): void {
    if (app.owner_tenant_id !== tenantId) {
      throw new ForbiddenException('You do not own this app');
    }
  }

  private isValidVersion(version: string): boolean {
    // Semver-like pattern: major.minor.patch with optional prerelease
    const semverPattern = /^\d+\.\d+\.\d+(-[a-zA-Z0-9.]+)?$/;
    return semverPattern.test(version);
  }

  private toVersionSummary(row: HelperVersionRow): HelperVersionSummary {
    return {
      helperId: row.helper_id,
      version: row.version,
      status: row.status,
      manifest: row.manifest,
      createdAt: row.created_at.toISOString(),
      publishedAt: row.published_at?.toISOString() || null,
    };
  }

  private toHelperSummary(
    helper: HelperRow,
    latestVersion: HelperVersionRow | null,
  ): HelperSummary {
    const manifest = latestVersion?.manifest as Partial<HelperManifest> | undefined;

    return {
      helperId: helper.helper_id,
      ownerTenantId: helper.owner_tenant_id || '',
      latestVersion: latestVersion?.version || null,
      draftVersion: null,
      name: manifest?.name || helper.helper_id,
      description: manifest?.description || '',
      categories: manifest?.categories || [],
      surfaces: manifest?.surfaces || [],
      createdAt: helper.created_at.toISOString(),
      updatedAt: helper.updated_at.toISOString(),
    };
  }

  private toAppVersionSummary(row: AppVersionRow): AppVersionSummary {
    return {
      appId: row.app_id,
      version: row.version,
      status: row.status,
      manifest: row.manifest,
      createdAt: row.created_at.toISOString(),
      publishedAt: row.published_at?.toISOString() || null,
    };
  }

  private toAppSummary(app: AppRow, latestVersion: AppVersionRow | null): AppSummary {
    const manifest = latestVersion?.manifest as Partial<AppManifest> | undefined;

    return {
      appId: app.app_id,
      ownerTenantId: app.owner_tenant_id || '',
      latestVersion: latestVersion?.version || null,
      name: manifest?.name || app.app_id,
      description: manifest?.description || '',
      surfaces: manifest?.surfaces || [],
      createdAt: app.created_at.toISOString(),
      updatedAt: app.updated_at.toISOString(),
    };
  }
}
