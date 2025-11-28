import {
  Body,
  ConflictException,
  Controller,
  Delete,
  Get,
  NotFoundException,
  Param,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import { nanoid } from 'nanoid';

import { ClerkAuthGuard } from '../auth/clerk-auth.guard';
import { HelpersRepository } from '../runs/repositories/helpers.repository';
import { InstallsRepository } from '../runs/repositories/installs.repository';
import {
  RequiresTenantAction,
  TenantContext,
  TenantGuard,
  TenantParam,
  type TenantContextPayload,
} from '../tenant';
import {
  CreateInstallDto,
  type InstallListResponse,
  type InstallResponse,
  ListInstallsQueryDto,
} from './dto/install.dto';

/**
 * InstallsController handles helper installations per tenant.
 *
 * An "install" represents a helper added to a workspace for a specific surface.
 * This is the bridge between the catalog (available helpers) and runs (execution).
 *
 * Security model:
 * - ClerkAuthGuard: Verifies JWT authentication
 * - TenantGuard: Verifies user has access to the tenant
 * - RequiresTenantAction: Checks permission level (manage_installs for write ops)
 */
@Controller('installs')
@UseGuards(ClerkAuthGuard, TenantGuard)
export class InstallsController {
  constructor(
    private readonly installsRepo: InstallsRepository,
    private readonly helpersRepo: HelpersRepository,
  ) {}

  /**
   * List all installs for the current tenant.
   *
   * GET /v1/installs?tenantId=xxx&surface=console&helperId=yyy
   */
  @Get()
  @TenantParam('tenantId')
  async list(
    @Query() query: ListInstallsQueryDto,
    @TenantContext() ctx: TenantContextPayload,
  ): Promise<InstallListResponse> {
    const installs = await this.installsRepo.findByTenantId(ctx.tenantId, {
      surface: query.surface,
      helperId: query.helperId,
    });

    // Enrich with helper names
    const enriched = await Promise.all(
      installs.map(async (install) => {
        try {
          const helper = await this.helpersRepo.findLatest(install.helper_id);
          return this.mapToResponse(install, helper);
        } catch {
          // Helper might have been deleted
          return this.mapToResponse(install, null);
        }
      }),
    );

    return {
      installs: enriched,
      total: enriched.length,
    };
  }

  /**
   * Get a specific install by ID.
   *
   * GET /v1/installs/:installId?tenantId=xxx
   */
  @Get(':installId')
  @TenantParam('tenantId')
  async get(
    @Param('installId') installId: string,
    @Query('tenantId') _tenantId: string,
    @TenantContext() ctx: TenantContextPayload,
  ): Promise<InstallResponse> {
    const install = await this.installsRepo.findById(installId);

    // Verify tenant ownership
    if (install.tenant_id !== ctx.tenantId) {
      throw new NotFoundException(`Install ${installId} not found`);
    }

    const helper = await this.helpersRepo.findLatest(install.helper_id).catch(() => null);
    return this.mapToResponse(install, helper);
  }

  /**
   * Create a new install (add helper to workspace).
   *
   * POST /v1/installs?tenantId=xxx
   * Body: { helperId, surface }
   *
   * The tenantId is passed via query parameter (or X-AC-Tenant-ID header),
   * NOT in the body. This ensures proper tenant isolation via TenantGuard.
   *
   * Requires manage_installs permission.
   */
  @Post()
  @TenantParam('tenantId')
  @RequiresTenantAction('manage_installs')
  async create(
    @Query('tenantId') _tenantId: string,
    @Body() dto: CreateInstallDto,
    @TenantContext() ctx: TenantContextPayload,
  ): Promise<InstallResponse> {
    // Verify helper exists
    const helper = await this.helpersRepo.findLatest(dto.helperId).catch(() => {
      throw new NotFoundException(`Helper ${dto.helperId} not found`);
    });

    // Check for existing install (same tenant + helper + surface)
    const existing = await this.installsRepo.findByTenantHelperSurface(
      ctx.tenantId,
      dto.helperId,
      dto.surface,
    );

    if (existing) {
      throw new ConflictException(
        `Helper ${dto.helperId} is already installed for ${dto.surface} in this workspace`,
      );
    }

    // Create the install
    const installId = `inst_${nanoid(12)}`;
    const install = await this.installsRepo.create({
      installId,
      tenantId: ctx.tenantId,
      helperId: dto.helperId,
      surface: dto.surface,
    });

    return this.mapToResponse(install, helper);
  }

  /**
   * Delete an install (remove helper from workspace).
   *
   * DELETE /v1/installs/:installId?tenantId=xxx
   *
   * Requires manage_installs permission.
   */
  @Delete(':installId')
  @TenantParam('tenantId')
  @RequiresTenantAction('manage_installs')
  async delete(
    @Param('installId') installId: string,
    @Query('tenantId') _tenantId: string,
    @TenantContext() ctx: TenantContextPayload,
  ): Promise<{ success: boolean }> {
    // Verify install exists and belongs to tenant
    const install = await this.installsRepo.findById(installId);
    if (install.tenant_id !== ctx.tenantId) {
      throw new NotFoundException(`Install ${installId} not found`);
    }

    await this.installsRepo.delete(installId);

    return { success: true };
  }

  private mapToResponse(
    install: { install_id: string; tenant_id: string; helper_id: string; surface: string; created_at?: Date },
    helper: { version: string; manifest: unknown } | null,
  ): InstallResponse {
    const manifest = helper?.manifest as { name?: string } | undefined;

    return {
      installId: install.install_id,
      tenantId: install.tenant_id,
      helperId: install.helper_id,
      helperVersion: helper?.version ?? 'unknown',
      surface: install.surface as InstallResponse['surface'],
      helperName: manifest?.name ?? install.helper_id,
      createdAt: install.created_at?.toISOString() ?? new Date().toISOString(),
    };
  }
}

