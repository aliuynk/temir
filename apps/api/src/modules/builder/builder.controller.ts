import { Body, Controller, Delete, Get, Param, Patch, Post, UseGuards } from '@nestjs/common';

import { ClerkAuthGuard } from '../auth/clerk-auth.guard';
import {
  TenantGuard,
  TenantContext,
  TenantParam,
  TenantId,
  type TenantContextPayload,
} from '../tenant';
import { BuilderService } from './builder.service';
import {
  CreateHelperDto,
  UpdateHelperDto,
  CreateVersionDto,
  PublishVersionDto,
  ValidateManifestDto,
} from './dto/builder.dto';
import { CreateAppDto, CreateAppVersionDto, PublishAppVersionDto, UpdateAppDto } from './dto/apps.dto';
import type {
  CreateHelperResponse,
  HelperDetail,
  HelperSummary,
  HelperVersionSummary,
  ManifestValidationResult,
  PublishResponse,
} from './dto/builder.dto';
import type {
  AppDetail,
  AppSummary,
  AppVersionSummary,
  CreateAppResponse,
  PublishAppResponse,
} from './dto/apps.dto';
import { ValidateAppManifestDto } from './dto/apps.dto';

/**
 * BuilderController exposes REST endpoints for helper creation and management.
 *
 * All endpoints require authentication and tenant context.
 *
 * API Design:
 * - POST   /builder/helpers                     - Create new helper
 * - GET    /builder/helpers                     - List tenant's helpers
 * - GET    /builder/helpers/:id                 - Get helper details
 * - PATCH  /builder/helpers/:id                 - Update helper manifest
 * - DELETE /builder/helpers/:id                 - Delete helper
 * - POST   /builder/helpers/:id/versions        - Create new version
 * - GET    /builder/helpers/:id/versions        - List all versions
 * - GET    /builder/helpers/:id/versions/:ver   - Get specific version
 * - POST   /builder/helpers/:id/versions/:ver/publish - Publish version
 * - POST   /builder/validate                    - Validate manifest (unauthenticated preview)
 */
@Controller('builder')
@UseGuards(ClerkAuthGuard, TenantGuard)
export class BuilderController {
  constructor(private readonly builder: BuilderService) {}

  // ============================================================================
  // Helper Endpoints
  // ============================================================================

  /**
   * Create a new helper.
   *
   * Creates both the helper record and an initial version.
   * If draft=true, the version is not published immediately.
   */
  @Post('helpers')
  async createHelper(
    @Body() dto: CreateHelperDto,
    @TenantContext() ctx: TenantContextPayload,
  ): Promise<CreateHelperResponse> {
    // Ensure tenant context matches dto
    dto.tenantId = ctx.tenantId;
    return this.builder.createHelper(dto, ctx.userId);
  }

  /**
   * List all helpers owned by the current tenant.
   */
  @Get('helpers')
  @TenantParam('tenantId')
  async listHelpers(@TenantId() tenantId: string): Promise<HelperSummary[]> {
    return this.builder.listHelpersByTenant(tenantId);
  }

  /**
   * Get detailed information about a specific helper.
   *
   * Includes all versions and metadata.
   */
  @Get('helpers/:helperId')
  @TenantParam('tenantId')
  async getHelper(
    @Param('helperId') helperId: string,
    @TenantId() tenantId: string,
  ): Promise<HelperDetail> {
    return this.builder.getHelper(helperId, tenantId);
  }

  /**
   * Update a helper's manifest.
   *
   * This updates the latest version's manifest.
   * For publishing a new version, use POST /helpers/:id/versions.
   */
  @Patch('helpers/:helperId')
  @TenantParam('tenantId')
  async updateHelper(
    @Param('helperId') helperId: string,
    @TenantId() tenantId: string,
    @Body() dto: UpdateHelperDto,
  ): Promise<HelperVersionSummary> {
    return this.builder.updateHelper(helperId, tenantId, dto);
  }

  /**
   * Delete a helper and all its versions.
   *
   * This is a destructive operation. Consider deprecating versions instead
   * if the helper has active installs.
   */
  @Delete('helpers/:helperId')
  @TenantParam('tenantId')
  async deleteHelper(
    @Param('helperId') helperId: string,
    @TenantId() tenantId: string,
  ): Promise<{ success: boolean }> {
    await this.builder.deleteHelper(helperId, tenantId);
    return { success: true };
  }

  // ============================================================================
  // Version Endpoints
  // ============================================================================

  /**
   * Create a new version of a helper.
   *
   * Version string must follow semver format (e.g., 1.0.0).
   * If publish=true, the version is immediately available in the catalog.
   */
  @Post('helpers/:helperId/versions')
  @TenantParam('tenantId')
  async createVersion(
    @Param('helperId') helperId: string,
    @TenantId() tenantId: string,
    @Body() dto: CreateVersionDto,
  ): Promise<HelperVersionSummary> {
    return this.builder.createVersion(helperId, tenantId, dto);
  }

  /**
   * List all versions of a helper.
   */
  @Get('helpers/:helperId/versions')
  @TenantParam('tenantId')
  async listVersions(
    @Param('helperId') helperId: string,
    @TenantId() tenantId: string,
  ): Promise<HelperVersionSummary[]> {
    return this.builder.listVersions(helperId, tenantId);
  }

  /**
   * Get a specific version of a helper.
   */
  @Get('helpers/:helperId/versions/:version')
  @TenantParam('tenantId')
  async getVersion(
    @Param('helperId') helperId: string,
    @Param('version') version: string,
    @TenantId() tenantId: string,
  ): Promise<HelperVersionSummary> {
    return this.builder.getVersion(helperId, version, tenantId);
  }

  /**
   * Publish a helper version.
   *
   * Makes the version available in the catalog for installation.
   * Validates the manifest is complete before publishing.
   */
  @Post('helpers/:helperId/versions/:version/publish')
  @TenantParam('tenantId')
  async publishVersion(
    @Param('helperId') helperId: string,
    @Param('version') version: string,
    @TenantId() tenantId: string,
    @Body() dto: PublishVersionDto,
  ): Promise<PublishResponse> {
    return this.builder.publishVersion(helperId, version, tenantId);
  }

  /**
   * Deprecate a helper version.
   *
   * Deprecated versions remain accessible but are hidden from the catalog.
   */
  @Post('helpers/:helperId/versions/:version/deprecate')
  @TenantParam('tenantId')
  async deprecateVersion(
    @Param('helperId') helperId: string,
    @Param('version') version: string,
    @TenantId() tenantId: string,
  ): Promise<{ success: boolean }> {
    await this.builder.deprecateVersion(helperId, version, tenantId);
    return { success: true };
  }

  // ============================================================================
  // Validation Endpoint
  // ============================================================================

  /**
   * Validate a manifest without creating a helper.
   *
   * Returns validation errors and warnings.
   * Useful for real-time validation in the UI.
   */
  @Post('validate')
  validateManifest(@Body() dto: ValidateManifestDto): ManifestValidationResult {
    return this.builder.validateManifest(dto.manifest);
  }

  // ============================================================================
  // Declarative App Endpoints
  // ============================================================================

  /**
   * Create a new declarative app.
   *
   * Creates both the app record and an initial version.
   */
  @Post('apps')
  async createApp(
    @Body() dto: CreateAppDto,
    @TenantContext() ctx: TenantContextPayload,
  ): Promise<CreateAppResponse> {
    dto.tenantId = ctx.tenantId;
    return this.builder.createApp(dto, ctx.userId);
  }

  /**
   * List all declarative apps owned by the current tenant.
   */
  @Get('apps')
  @TenantParam('tenantId')
  async listApps(@TenantId() tenantId: string): Promise<AppSummary[]> {
    return this.builder.listAppsByTenant(tenantId);
  }

  /**
   * Get detailed information about a specific app.
   */
  @Get('apps/:appId')
  @TenantParam('tenantId')
  async getApp(@Param('appId') appId: string, @TenantId() tenantId: string): Promise<AppDetail> {
    return this.builder.getApp(appId, tenantId);
  }

  /**
   * Update an app's latest manifest (in-place).
   *
   * Note: v1 treats versions as immutable; this endpoint exists primarily for early iteration
   * and will later be constrained to draft versions only.
   */
  @Patch('apps/:appId')
  @TenantParam('tenantId')
  async updateApp(
    @Param('appId') appId: string,
    @TenantId() tenantId: string,
    @Body() dto: UpdateAppDto,
  ): Promise<AppVersionSummary> {
    return this.builder.updateApp(appId, tenantId, dto);
  }

  /**
   * Delete an app and all its versions.
   */
  @Delete('apps/:appId')
  @TenantParam('tenantId')
  async deleteApp(
    @Param('appId') appId: string,
    @TenantId() tenantId: string,
  ): Promise<{ success: boolean }> {
    await this.builder.deleteApp(appId, tenantId);
    return { success: true };
  }

  /**
   * Create a new version of an app.
   */
  @Post('apps/:appId/versions')
  @TenantParam('tenantId')
  async createAppVersion(
    @Param('appId') appId: string,
    @TenantId() tenantId: string,
    @Body() dto: CreateAppVersionDto,
  ): Promise<AppVersionSummary> {
    return this.builder.createAppVersion(appId, tenantId, dto);
  }

  /**
   * List all versions of an app.
   */
  @Get('apps/:appId/versions')
  @TenantParam('tenantId')
  async listAppVersions(
    @Param('appId') appId: string,
    @TenantId() tenantId: string,
  ): Promise<AppVersionSummary[]> {
    return this.builder.listAppVersions(appId, tenantId);
  }

  /**
   * Get a specific version of an app.
   */
  @Get('apps/:appId/versions/:version')
  @TenantParam('tenantId')
  async getAppVersion(
    @Param('appId') appId: string,
    @Param('version') version: string,
    @TenantId() tenantId: string,
  ): Promise<AppVersionSummary> {
    return this.builder.getAppVersion(appId, version, tenantId);
  }

  /**
   * Publish an app version.
   */
  @Post('apps/:appId/versions/:version/publish')
  @TenantParam('tenantId')
  async publishAppVersion(
    @Param('appId') appId: string,
    @Param('version') version: string,
    @TenantId() tenantId: string,
    @Body() _dto: PublishAppVersionDto,
  ): Promise<PublishAppResponse> {
    return this.builder.publishAppVersion(appId, version, tenantId);
  }

  /**
   * Validate an app manifest without creating an app.
   */
  @Post('apps/validate')
  validateAppManifest(@Body() dto: ValidateAppManifestDto): ManifestValidationResult {
    return this.builder.validateAppManifest(dto.manifest);
  }
}
