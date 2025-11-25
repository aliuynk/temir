import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Patch,
  Post,
  UseGuards,
} from '@nestjs/common';
import { IsEnum, IsString, MaxLength } from 'class-validator';

import type { TenantRole } from '../../database/control-db.types';
import { ClerkAuthGuard } from '../auth/clerk-auth.guard';
import {
  RequiresTenantAction,
  TenantContext,
  TenantParam,
  UserId,
} from './tenant.decorators';
import { TenantGuard } from './tenant.guard';
import { TenantService } from './tenant.service';
import type { TenantContextPayload, TenantSummary, UserTenantMembership } from './tenant.types';

/**
 * DTO for adding a member to a tenant.
 */
class AddMemberDto {
  @IsString()
  @MaxLength(255)
  userId!: string;

  @IsEnum(['owner', 'admin', 'member', 'viewer'])
  role!: TenantRole;
}

/**
 * DTO for updating a member's role.
 */
class UpdateMemberRoleDto {
  @IsEnum(['owner', 'admin', 'member', 'viewer'])
  role!: TenantRole;
}

/**
 * TenantController provides APIs for tenant management.
 *
 * Endpoints:
 * - GET /tenants - List tenants the user has access to
 * - GET /tenants/:tenantId/members - List members of a tenant (admin+)
 * - POST /tenants/:tenantId/members - Add a member to a tenant (admin+)
 * - PATCH /tenants/:tenantId/members/:userId - Update a member's role (admin+)
 * - DELETE /tenants/:tenantId/members/:userId - Remove a member (admin+)
 */
@Controller('tenants')
@UseGuards(ClerkAuthGuard)
export class TenantController {
  constructor(private readonly tenantService: TenantService) {}

  /**
   * List all tenants the authenticated user has access to.
   * Used for tenant switcher UI.
   */
  @Get()
  async listMyTenants(@UserId() userId: string): Promise<TenantSummary[]> {
    return this.tenantService.getTenantsForUser(userId);
  }

  /**
   * Get members of a tenant.
   * Requires admin or owner role.
   */
  @Get(':tenantId/members')
  @UseGuards(TenantGuard)
  @TenantParam('tenantId')
  @RequiresTenantAction('manage_members')
  async getMembers(
    @Param('tenantId') tenantId: string,
    @TenantContext() ctx: TenantContextPayload,
  ): Promise<UserTenantMembership[]> {
    return this.tenantService.getTenantMembers(ctx.userId, tenantId);
  }

  /**
   * Add a user to a tenant.
   * Requires admin or owner role.
   */
  @Post(':tenantId/members')
  @UseGuards(TenantGuard)
  @TenantParam('tenantId')
  @RequiresTenantAction('manage_members')
  async addMember(
    @Param('tenantId') tenantId: string,
    @Body() dto: AddMemberDto,
    @TenantContext() ctx: TenantContextPayload,
  ): Promise<UserTenantMembership> {
    return this.tenantService.addMember(
      ctx.userId,
      tenantId,
      dto.userId,
      dto.role,
    );
  }

  /**
   * Update a member's role in a tenant.
   * Requires admin or owner role.
   */
  @Patch(':tenantId/members/:userId')
  @UseGuards(TenantGuard)
  @TenantParam('tenantId')
  @RequiresTenantAction('manage_members')
  async updateMemberRole(
    @Param('tenantId') tenantId: string,
    @Param('userId') targetUserId: string,
    @Body() dto: UpdateMemberRoleDto,
    @TenantContext() ctx: TenantContextPayload,
  ): Promise<UserTenantMembership> {
    return this.tenantService.updateMemberRole(
      ctx.userId,
      tenantId,
      targetUserId,
      dto.role,
    );
  }

  /**
   * Remove a member from a tenant.
   * Requires admin or owner role.
   */
  @Delete(':tenantId/members/:userId')
  @UseGuards(TenantGuard)
  @TenantParam('tenantId')
  @RequiresTenantAction('manage_members')
  async removeMember(
    @Param('tenantId') tenantId: string,
    @Param('userId') targetUserId: string,
    @TenantContext() ctx: TenantContextPayload,
  ): Promise<{ success: boolean }> {
    await this.tenantService.removeMember(ctx.userId, tenantId, targetUserId);
    return { success: true };
  }
}

