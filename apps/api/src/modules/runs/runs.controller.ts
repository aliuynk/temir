import {
  Body,
  Controller,
  ForbiddenException,
  Get,
  HttpCode,
  Param,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import { ClerkAuthGuard } from '../auth/clerk-auth.guard';
import {
  TenantGuard,
  TenantContext,
  TenantParam,
  RequiresTenantAction,
  type TenantContextPayload,
} from '../tenant';
import { CancelRunDto } from './dto/cancel-run.dto';
import { CreateRunDto } from './dto/create-run.dto';
import { ListRunsQueryDto, type ListRunsResponseDto } from './dto/list-runs.dto';
import { InstallsRepository } from './repositories/installs.repository';
import { RunsRepository } from './repositories/runs.repository';
import { RunsService } from './runs.service';
import { HelpersRepository } from './repositories/helpers.repository';

/**
 * RunsController handles run creation and retrieval with tenant isolation.
 *
 * Security model:
 * - ClerkAuthGuard: Verifies JWT authentication
 * - TenantGuard: Verifies user has access to the tenant
 * - Install ownership: Verifies install belongs to the user's tenant
 * - Run ownership: Verifies run belongs to the user's tenant
 *
 * All endpoints require explicit tenantId to establish tenant context.
 */
@Controller('runs')
@UseGuards(ClerkAuthGuard, TenantGuard)
export class RunsController {
  constructor(
    private readonly runs: RunsService,
    private readonly installsRepo: InstallsRepository,
    private readonly runsRepo: RunsRepository,
    private readonly helpersRepo: HelpersRepository,
  ) {}

  /**
   * List runs for a tenant with pagination and filtering.
   * Supports filtering by helper, install, status, surface, and date range.
   */
  @Get()
  @TenantParam('tenantId')
  async listRuns(
    @Query() query: ListRunsQueryDto,
    @TenantContext() ctx: TenantContextPayload,
  ): Promise<ListRunsResponseDto> {
    // Ensure tenant context matches the query
    if (query.tenantId !== ctx.tenantId) {
      throw new ForbiddenException('Tenant mismatch');
    }

    const { runs, total } = await this.runsRepo.listForTenant(query);

    // Enrich with helper names
    const helperIds = [...new Set(runs.map((r) => r.helperId))];
    const helperNames = new Map<string, string>();

    for (const helperId of helperIds) {
      try {
        const helper = await this.helpersRepo.findLatest(helperId);
        if (helper?.manifest) {
          const manifest = helper.manifest as { name?: string };
          helperNames.set(helperId, manifest.name ?? helperId);
        }
      } catch {
        // Fallback to helperId if not found
        helperNames.set(helperId, helperId);
      }
    }

    const enrichedRuns = runs.map((run) => ({
      ...run,
      helperName: helperNames.get(run.helperId) ?? run.helperId,
    }));

    const limit = query.limit ?? 20;
    const offset = query.offset ?? 0;

    return {
      runs: enrichedRuns,
      total,
      limit,
      offset,
      hasMore: offset + runs.length < total,
    };
  }

  /**
   * Create a new run for a helper.
   *
   * Requires tenantId in the request body. The guard verifies the user
   * has access to this tenant, and we additionally verify the install
   * belongs to this tenant.
   */
  @Post()
  @TenantParam('tenantId')
  async start(
    @Body() body: CreateRunDto,
    @TenantContext() ctx: TenantContextPayload,
  ) {
    // Verify the install belongs to the user's tenant (defense in depth)
    const install = await this.installsRepo.findById(body.installId);
    if (install.tenant_id !== ctx.tenantId) {
      throw new ForbiddenException(
        `Install ${body.installId} does not belong to tenant ${ctx.tenantId}`,
      );
    }

    // Inject user and tenant context into metadata for audit trail
    body.metadata = body.metadata || {};
    body.metadata.user = {
      id: ctx.userId,
      ...(typeof body.metadata.user === 'object' ? body.metadata.user : {}),
    };
    body.metadata.tenant = {
      id: ctx.tenantId,
      role: ctx.role,
    };

    return this.runs.createRun(body);
  }

  /**
   * Get a run by ID.
   *
   * Requires tenantId as a query parameter for tenant context.
   * Verifies the run belongs to the specified tenant.
   */
  @Get(':id')
  @TenantParam('tenantId')
  async getRun(
    @Param('id') id: string,
    @Query('tenantId') _tenantId: string, // Used by TenantGuard
    @TenantContext() ctx: TenantContextPayload,
  ) {
    // First get the run to verify tenant ownership
    const run = await this.runsRepo.findById(id);

    if (run && run.tenantId !== ctx.tenantId) {
      throw new ForbiddenException(
        `Run ${id} does not belong to tenant ${ctx.tenantId}`,
      );
    }

    // Return full run details with receipt and events
    return this.runs.getRun(id);
  }

  /**
   * Request cancellation of a running or pending run.
   *
   * This signals the Temporal workflow. The run will eventually transition to
   * `cancelled` (or complete if it finishes before the cancel takes effect).
   */
  @Post(':id/cancel')
  @HttpCode(200)
  @TenantParam('tenantId')
  @RequiresTenantAction('run')
  async cancelRun(
    @Param('id') id: string,
    @Query('tenantId') _tenantId: string,
    @Body() body: CancelRunDto,
    @TenantContext() ctx: TenantContextPayload,
  ) {
    // Ensure the run belongs to this tenant
    const run = await this.runsRepo.findById(id);
    if (run && run.tenantId !== ctx.tenantId) {
      throw new ForbiddenException(`Run ${id} does not belong to tenant ${ctx.tenantId}`);
    }

    return this.runs.requestCancelRun(id, body.reason, ctx);
  }
}
