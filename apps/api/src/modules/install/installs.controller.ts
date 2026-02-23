import {
  Body,
  ConflictException,
  Controller,
  Delete,
  Get,
  NotFoundException,
  Param,
  Patch,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import { nanoid } from 'nanoid';

import { ClerkAuthGuard } from '../auth/clerk-auth.guard';
import { HelpersRepository } from '../runs/repositories/helpers.repository';
import { InstallsRepository, type InstallRow } from '../runs/repositories/installs.repository';
import { RequiresTenantAction, TenantContext, TenantParam } from '../tenant/tenant.decorators';
import { TenantGuard } from '../tenant/tenant.guard';
import type { TenantContextPayload } from '../tenant/tenant.types';
import { CreateInstallDto, ListInstallsQueryDto, UpdateInstallPricingDto } from './dto/install.dto';
import type {
  InstallListResponse,
  InstallPricingResponse,
  InstallResponse,
  TrialUsageResponse,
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
          const helper = await this.helpersRepo.findLatestAccessible(
            install.helper_id,
            ctx.tenantId,
          );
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

    const helper = await this.helpersRepo
      .findLatestAccessible(install.helper_id, ctx.tenantId)
      .catch(() => null);
    return this.mapToResponse(install, helper);
  }

  /**
   * Create a new install (add helper to workspace).
   *
   * POST /v1/installs?tenantId=xxx
   * Body: { helperId, surface }
   *
   * The tenantId is passed via query parameter (or X-Temir-Tenant-ID header),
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
    // Verify helper exists and is installable for this tenant.
    const helper = await this.helpersRepo
      .findLatestAccessible(dto.helperId, ctx.tenantId)
      .catch(() => {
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

  /**
   * Update install pricing configuration.
   *
   * PATCH /v1/installs/:installId/pricing?tenantId=xxx
   * Body: { mode, paidPriceMinor?, currency?, trial? }
   *
   * Allows tenants to configure pricing overrides:
   * - Free mode: Helper runs for free (subject to platform floors)
   * - Trial mode: Limited free usage before paid mode kicks in
   * - Paid mode: Custom price per run (must meet platform floor)
   *
   * Requires manage_installs permission.
   */
  @Patch(':installId/pricing')
  @TenantParam('tenantId')
  @RequiresTenantAction('manage_installs')
  async updatePricing(
    @Param('installId') installId: string,
    @Query('tenantId') _tenantId: string,
    @Body() dto: UpdateInstallPricingDto,
    @TenantContext() ctx: TenantContextPayload,
  ): Promise<InstallResponse> {
    // Verify install exists and belongs to tenant
    const install = await this.installsRepo.findById(installId);
    if (install.tenant_id !== ctx.tenantId) {
      throw new NotFoundException(`Install ${installId} not found`);
    }

    // Convert DTO to storage format (snake_case)
    const pricingData: Record<string, unknown> = {
      mode: dto.mode,
      currency: dto.currency ?? 'USD',
    };

    if (dto.paidPriceMinor !== undefined) {
      pricingData.paid_price_minor = dto.paidPriceMinor;
    }

    if (dto.trial) {
      pricingData.trial = {
        runs_limit: dto.trial.runsLimit,
        credits_limit_minor: dto.trial.creditsLimitMinor,
        until: dto.trial.until,
      };
    }

    const updated = await this.installsRepo.updatePricing(installId, pricingData);
    const helper = await this.helpersRepo
      .findLatestAccessible(updated.helper_id, ctx.tenantId)
      .catch(() => null);

    return this.mapToResponse(updated, helper);
  }

  /**
   * Reset trial usage counters for an install.
   *
   * POST /v1/installs/:installId/trial/reset?tenantId=xxx
   *
   * Requires manage_installs permission.
   */
  @Post(':installId/trial/reset')
  @TenantParam('tenantId')
  @RequiresTenantAction('manage_installs')
  async resetTrialUsage(
    @Param('installId') installId: string,
    @Query('tenantId') _tenantId: string,
    @TenantContext() ctx: TenantContextPayload,
  ): Promise<{ success: boolean }> {
    // Verify install exists and belongs to tenant
    const install = await this.installsRepo.findById(installId);
    if (install.tenant_id !== ctx.tenantId) {
      throw new NotFoundException(`Install ${installId} not found`);
    }

    await this.installsRepo.resetTrialUsage(installId);

    return { success: true };
  }

  private mapToResponse(
    install: InstallRow & { created_at?: Date },
    helper: { version: string; manifest: unknown } | null,
  ): InstallResponse {
    const manifest = helper?.manifest as { name?: string } | undefined;

    // Parse install pricing
    const rawPricing = install.install_pricing as Record<string, unknown> | null;
    let pricing: InstallPricingResponse | undefined;

    if (rawPricing && typeof rawPricing === 'object') {
      pricing = {
        mode: (rawPricing.mode as 'free' | 'trial' | 'paid') ?? 'paid',
        currency: (rawPricing.currency as string) ?? 'USD',
      };

      if (rawPricing.paid_price_minor !== undefined) {
        pricing.paidPriceMinor = rawPricing.paid_price_minor as number;
      }

      const trialRaw = rawPricing.trial as Record<string, unknown> | undefined;
      if (trialRaw) {
        pricing.trial = {
          runsLimit: trialRaw.runs_limit as number | undefined,
          creditsLimitMinor: trialRaw.credits_limit_minor as number | undefined,
          until: trialRaw.until as string | undefined,
        };
      }
    }

    // Trial usage
    let trialUsage: TrialUsageResponse | undefined;
    if (install.trial_runs_used !== undefined || install.trial_credits_used_minor !== undefined) {
      trialUsage = {
        runsUsed: install.trial_runs_used ?? 0,
        creditsUsedMinor: install.trial_credits_used_minor ?? 0,
      };
    }

    return {
      installId: install.install_id,
      tenantId: install.tenant_id,
      helperId: install.helper_id,
      helperVersion: helper?.version ?? 'unknown',
      surface: install.surface as InstallResponse['surface'],
      helperName: manifest?.name ?? install.helper_id,
      pricing,
      trialUsage,
      createdAt: install.created_at?.toISOString() ?? new Date().toISOString(),
    };
  }
}
