import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';

import type { InviteStatus, TenantRole } from '../../database/control-db.types';
import { ClerkAuthGuard } from '../auth/clerk-auth.guard';
import { UserEmail } from '../auth/user-email.decorator';
import {
  AcceptInviteDto,
  CreateTenantDto,
  type CreateTenantResponse,
  InviteMemberDto,
  type InviteResponse,
  type OnboardingStatusResponse,
  type TenantDetailsResponse,
} from './dto/tenant.dto';
import { OnboardingService } from './onboarding.service';
import {
  RequiresTenantAction,
  TenantParam,
  UserId,
} from './tenant.decorators';
import { TenantGuard } from './tenant.guard';
import type { TenantSummary } from './tenant.types';

/**
 * OnboardingController provides APIs for tenant creation and user onboarding.
 *
 * Endpoints:
 * - GET /onboarding/status - Get onboarding status (tenants + pending invites)
 * - POST /onboarding/tenants - Create a new tenant
 * - GET /onboarding/tenants - List user's tenants (for switcher)
 * - GET /onboarding/tenants/:tenantId - Get tenant details
 *
 * Invitation endpoints:
 * - POST /onboarding/tenants/:tenantId/invites - Invite a member
 * - GET /onboarding/tenants/:tenantId/invites - List invitations
 * - DELETE /onboarding/tenants/:tenantId/invites/:inviteId - Revoke invitation
 * - POST /onboarding/invites/accept - Accept an invitation
 */
@Controller('onboarding')
@UseGuards(ClerkAuthGuard)
export class OnboardingController {
  constructor(private readonly onboardingService: OnboardingService) {}

  /**
   * Get onboarding status for the current user.
   * Returns their tenants and any pending invitations.
   */
  @Get('status')
  async getOnboardingStatus(
    @UserId() userId: string,
    @UserEmail() email: string | undefined,
  ): Promise<OnboardingStatusResponse> {
    return this.onboardingService.getOnboardingStatus(userId, email);
  }

  /**
   * Create a new tenant with the current user as owner.
   */
  @Post('tenants')
  async createTenant(
    @UserId() userId: string,
    @Body() dto: CreateTenantDto,
  ): Promise<CreateTenantResponse> {
    return this.onboardingService.createTenant(userId, dto);
  }

  /**
   * List all tenants the current user has access to.
   * Used for tenant switcher.
   */
  @Get('tenants')
  async listTenants(@UserId() userId: string): Promise<TenantSummary[]> {
    return this.onboardingService.getUserTenants(userId);
  }

  /**
   * Get details of a specific tenant.
   */
  @Get('tenants/:tenantId')
  async getTenantDetails(
    @UserId() userId: string,
    @Param('tenantId') tenantId: string,
  ): Promise<TenantDetailsResponse> {
    return this.onboardingService.getTenantDetails(userId, tenantId);
  }

  /**
   * Invite a user to a tenant.
   * Requires manage_members permission.
   */
  @Post('tenants/:tenantId/invites')
  @UseGuards(TenantGuard)
  @TenantParam('tenantId')
  @RequiresTenantAction('manage_members')
  async inviteMember(
    @UserId() userId: string,
    @Param('tenantId') tenantId: string,
    @Body() dto: InviteMemberDto,
  ): Promise<InviteResponse> {
    return this.onboardingService.inviteMember(userId, tenantId, dto);
  }

  /**
   * List invitations for a tenant.
   * Requires manage_members permission.
   */
  @Get('tenants/:tenantId/invites')
  @UseGuards(TenantGuard)
  @TenantParam('tenantId')
  @RequiresTenantAction('manage_members')
  async listInvitations(
    @UserId() userId: string,
    @Param('tenantId') tenantId: string,
    @Query('status') status?: InviteStatus,
  ): Promise<InviteResponse[]> {
    const invites = await this.onboardingService.getTenantInvitations(
      userId,
      tenantId,
      status,
    );

    return invites.map((invite) => ({
      inviteId: invite.inviteId,
      email: invite.email,
      role: invite.role,
      expiresAt: invite.expiresAt,
      status: invite.status,
    }));
  }

  /**
   * Revoke a pending invitation.
   * Requires manage_members permission.
   */
  @Delete('tenants/:tenantId/invites/:inviteId')
  @UseGuards(TenantGuard)
  @TenantParam('tenantId')
  @RequiresTenantAction('manage_members')
  async revokeInvitation(
    @UserId() userId: string,
    @Param('tenantId') tenantId: string,
    @Param('inviteId') inviteId: string,
  ): Promise<{ success: boolean }> {
    await this.onboardingService.revokeInvitation(userId, tenantId, inviteId);
    return { success: true };
  }

  /**
   * Preview an invitation before accepting.
   * Shows workspace name, role, and expiration without requiring auth.
   * Used to show invite details on the accept page.
   */
  @Get('invites/preview')
  async previewInvitation(
    @Query('token') token: string,
  ): Promise<{
    valid: boolean;
    tenantName?: string;
    role?: TenantRole;
    expiresAt?: Date;
    status?: 'pending' | 'accepted' | 'expired' | 'revoked';
    message?: string;
  }> {
    return this.onboardingService.previewInvitation(token);
  }

  /**
   * Accept an invitation using the token.
   * This endpoint does not require tenant context since the user
   * doesn't have access yet.
   */
  @Post('invites/accept')
  async acceptInvitation(
    @UserId() userId: string,
    @Body() dto: AcceptInviteDto,
  ): Promise<{ tenantId: string; tenantName: string; tenantSlug: string; role: TenantRole }> {
    return this.onboardingService.acceptInvitation(userId, dto.token);
  }
}

