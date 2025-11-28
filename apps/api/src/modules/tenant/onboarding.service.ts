import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Inject,
  Injectable,
  Logger,
  NotFoundException,
  forwardRef,
} from '@nestjs/common';
import type { Kysely } from 'kysely';
import { nanoid } from 'nanoid';

import type { AppControlDatabase, TenantRole } from '../../database/control-db.types';
import { TenantInstallService } from '../install/tenant-install.service';
import type {
  CreateTenantDto,
  CreateTenantResponse,
  InviteMemberDto,
  InviteResponse,
  OnboardingStatusResponse,
  TenantDetailsResponse,
} from './dto/tenant.dto';
import { InvitationsRepository, type InviteRecord } from './invitations.repository';
import { canPerformAction, hasMinimumRole, type TenantSummary } from './tenant.types';
import { TenantsRepository } from './tenants.repository';
import { UserTenantsRepository } from './user-tenants.repository';

/**
 * OnboardingService handles tenant creation, invitation, and user onboarding flows.
 *
 * Key responsibilities:
 * - Create new tenants with the creator as owner
 * - Auto-install catalog helpers for new tenants
 * - Manage invitation lifecycle (create, accept, revoke)
 * - Provide onboarding status for new users
 * - Handle first-time user setup
 */
@Injectable()
export class OnboardingService {
  private readonly logger = new Logger(OnboardingService.name);

  constructor(
    private readonly tenantsRepo: TenantsRepository,
    private readonly userTenantsRepo: UserTenantsRepository,
    private readonly invitationsRepo: InvitationsRepository,
    @Inject(forwardRef(() => TenantInstallService))
    private readonly tenantInstallService: TenantInstallService,
  ) {}

  /**
   * Get onboarding status for a user.
   * Returns their tenants and any pending invitations.
   */
  async getOnboardingStatus(
    userId: string,
    userEmail?: string,
  ): Promise<OnboardingStatusResponse> {
    const tenants = await this.userTenantsRepo.findTenantsForUser(userId);

    // Get pending invitations if email is provided
    let pendingInvites: OnboardingStatusResponse['pendingInvites'] = [];
    if (userEmail) {
      const invites = await this.invitationsRepo.findPendingByEmail(userEmail);

      // Enrich with tenant names
      pendingInvites = await Promise.all(
        invites.map(async (invite) => {
          const tenant = await this.tenantsRepo.findById(invite.tenantId);
          // Issue a fresh token for in-app acceptance (invalidates previous token)
          const token = await this.invitationsRepo.issueNewToken(invite.inviteId);
          return {
            inviteId: invite.inviteId,
            tenantName: tenant?.name ?? 'Unknown',
            role: invite.role,
            invitedBy: invite.invitedByUserId,
            expiresAt: invite.expiresAt,
            token: token ?? undefined,
          };
        }),
      );
    }

    return {
      hasAnyTenant: tenants.length > 0,
      tenants: tenants.map((t) => ({
        tenantId: t.tenantId,
        name: t.name,
        role: t.role,
      })),
      pendingInvites,
    };
  }

  /**
   * Create a new tenant with the current user as owner.
   */
  async createTenant(userId: string, dto: CreateTenantDto): Promise<CreateTenantResponse> {
    const db = this.tenantsRepo.getDb();

    // Generate tenant ID from slug or name
    const slug = dto.slug ?? this.generateSlug(dto.name);
    const tenantId = slug;

    // Check if tenant ID already exists
    const exists = await this.tenantsRepo.exists(tenantId);
    if (exists) {
      throw new ConflictException(`A tenant with ID '${tenantId}' already exists`);
    }

    // Use transaction to create tenant and membership atomically
    const result = await db.transaction().execute(async (trx) => {
      // Create the tenant
      const tenant = await this.tenantsRepo.create(
        { tenantId, name: dto.name },
        trx.withSchema('app_control') as unknown as Kysely<AppControlDatabase>,
      );

      // Add creator as owner
      const membership = await this.userTenantsRepo.create(
        { userId, tenantId, role: 'owner' },
        trx.withSchema('app_control') as unknown as Kysely<AppControlDatabase>,
      );

      return { tenant, membership };
    });

    this.logger.log(`User ${userId} created tenant ${tenantId}`);

    // Auto-install catalog helpers for the new tenant (async, non-blocking)
    this.tenantInstallService.autoInstallCatalogHelpers(tenantId).catch((err) => {
      this.logger.warn(`Failed to auto-install helpers for tenant ${tenantId}: ${err}`);
    });

    return {
      tenantId: result.tenant.tenantId,
      name: result.tenant.name,
      slug: tenantId,
      role: result.membership.role,
      createdAt: result.tenant.createdAt,
    };
  }

  /**
   * Get detailed tenant information.
   */
  async getTenantDetails(
    userId: string,
    tenantId: string,
  ): Promise<TenantDetailsResponse> {
    // Verify user has access
    const membership = await this.userTenantsRepo.findMembership(userId, tenantId);
    if (!membership) {
      throw new ForbiddenException(`You do not have access to tenant ${tenantId}`);
    }

    const tenant = await this.tenantsRepo.findById(tenantId);
    if (!tenant) {
      throw new NotFoundException(`Tenant ${tenantId} not found`);
    }

    const memberCount = await this.tenantsRepo.getMemberCount(tenantId);

    return {
      tenantId: tenant.tenantId,
      name: tenant.name,
      slug: tenant.tenantId, // Using tenantId as slug
      createdAt: tenant.createdAt,
      memberCount,
      currentUserRole: membership.role,
    };
  }

  /**
   * Invite a user to a tenant.
   */
  async inviteMember(
    requestingUserId: string,
    tenantId: string,
    dto: InviteMemberDto,
  ): Promise<InviteResponse> {
    // Verify requester has permission
    const requesterRole = await this.getUserRole(requestingUserId, tenantId);
    if (!requesterRole) {
      throw new ForbiddenException(`You do not have access to tenant ${tenantId}`);
    }

    if (!canPerformAction(requesterRole, 'manage_members')) {
      throw new ForbiddenException('You do not have permission to invite members');
    }

    // Can't invite with a role higher than your own
    if (!hasMinimumRole(requesterRole, dto.role)) {
      throw new ForbiddenException(
        `You cannot invite with the ${dto.role} role as it exceeds your own permissions`,
      );
    }

    // Check if user is already a member
    const existingMembers = await this.userTenantsRepo.findByTenantId(tenantId);
    // Note: We can't check by email since we only have userId in memberships
    // This would require a Clerk API call to look up user by email

    // Check for existing pending invitation
    const hasPending = await this.invitationsRepo.hasPendingInvite(tenantId, dto.email);
    if (hasPending) {
      throw new ConflictException(
        `A pending invitation already exists for ${dto.email}`,
      );
    }

    // Create the invitation
    const { invite, token } = await this.invitationsRepo.create({
      tenantId,
      email: dto.email,
      role: dto.role,
      invitedByUserId: requestingUserId,
      message: dto.message,
    });

    this.logger.log(
      `User ${requestingUserId} invited ${dto.email} to tenant ${tenantId} as ${dto.role}`,
    );

    // Build the invitation URL
    // In production, this should come from config
    const baseUrl = process.env.WEB_BASE_URL ?? 'http://localhost:3000';
    const inviteUrl = `${baseUrl}/onboarding?token=${encodeURIComponent(token)}`;

    // TODO: Send invitation email with inviteUrl
    // For now, we return the token so the UI can display/copy it

    return {
      inviteId: invite.inviteId,
      email: invite.email,
      role: invite.role,
      expiresAt: invite.expiresAt,
      status: invite.status,
      token, // Include the raw token for immediate use
      inviteUrl, // Include the full URL for convenience
    };
  }

  /**
   * Accept an invitation using the token.
   * Returns full tenant info so the frontend can display it properly.
   */
  async acceptInvitation(
    userId: string,
    token: string,
  ): Promise<{ tenantId: string; tenantName: string; tenantSlug: string; role: TenantRole }> {
    // Find the invitation
    const invite = await this.invitationsRepo.findByToken(token);
    if (!invite) {
      throw new NotFoundException('Invalid or expired invitation');
    }

    // Check if already expired
    if (invite.status !== 'pending') {
      throw new BadRequestException(`This invitation has already been ${invite.status}`);
    }

    if (new Date() > invite.expiresAt) {
      // Mark as expired
      await this.invitationsRepo.revoke(invite.inviteId);
      throw new BadRequestException('This invitation has expired');
    }

    // Get tenant details for the response
    const tenant = await this.tenantsRepo.findById(invite.tenantId);
    if (!tenant) {
      throw new NotFoundException(`Tenant ${invite.tenantId} not found`);
    }

    // Check if user is already a member
    const existingMembership = await this.userTenantsRepo.findMembership(
      userId,
      invite.tenantId,
    );
    if (existingMembership) {
      // Mark invitation as accepted but don't create duplicate membership
      await this.invitationsRepo.markAccepted(invite.inviteId, userId);
      return {
        tenantId: invite.tenantId,
        tenantName: tenant.name,
        tenantSlug: tenant.tenantId, // Using tenantId as slug
        role: existingMembership.role,
      };
    }

    const db = this.tenantsRepo.getDb();

    // Use transaction to accept invite and create membership
    await db.transaction().execute(async (trx) => {
      // Mark invitation as accepted
      await this.invitationsRepo.markAccepted(
        invite.inviteId,
        userId,
        trx.withSchema('app_control') as unknown as Kysely<AppControlDatabase>,
      );

      // Create membership
      await this.userTenantsRepo.create(
        {
          userId,
          tenantId: invite.tenantId,
          role: invite.role,
        },
        trx.withSchema('app_control') as unknown as Kysely<AppControlDatabase>,
      );
    });

    this.logger.log(
      `User ${userId} accepted invitation to tenant ${invite.tenantId} as ${invite.role}`,
    );

    return {
      tenantId: invite.tenantId,
      tenantName: tenant.name,
      tenantSlug: tenant.tenantId,
      role: invite.role,
    };
  }

  /**
   * Revoke a pending invitation.
   */
  async revokeInvitation(
    requestingUserId: string,
    tenantId: string,
    inviteId: string,
  ): Promise<void> {
    // Verify requester has permission
    const requesterRole = await this.getUserRole(requestingUserId, tenantId);
    if (!requesterRole) {
      throw new ForbiddenException(`You do not have access to tenant ${tenantId}`);
    }

    if (!canPerformAction(requesterRole, 'manage_members')) {
      throw new ForbiddenException('You do not have permission to manage invitations');
    }

    // Find the invitation
    const invite = await this.invitationsRepo.findById(inviteId);
    if (!invite) {
      throw new NotFoundException('Invitation not found');
    }

    if (invite.tenantId !== tenantId) {
      throw new ForbiddenException('Invitation does not belong to this tenant');
    }

    if (invite.status !== 'pending') {
      throw new BadRequestException(`Cannot revoke an invitation that is ${invite.status}`);
    }

    await this.invitationsRepo.revoke(inviteId);

    this.logger.log(`User ${requestingUserId} revoked invitation ${inviteId}`);
  }

  /**
   * Get all invitations for a tenant.
   */
  async getTenantInvitations(
    requestingUserId: string,
    tenantId: string,
    status?: 'pending' | 'accepted' | 'expired' | 'revoked',
  ): Promise<InviteRecord[]> {
    // Verify requester has permission
    const requesterRole = await this.getUserRole(requestingUserId, tenantId);
    if (!requesterRole) {
      throw new ForbiddenException(`You do not have access to tenant ${tenantId}`);
    }

    if (!canPerformAction(requesterRole, 'manage_members')) {
      throw new ForbiddenException('You do not have permission to view invitations');
    }

    return this.invitationsRepo.findByTenantId(tenantId, { status });
  }

  /**
   * Get all tenants for a user (for tenant switcher).
   */
  async getUserTenants(userId: string): Promise<TenantSummary[]> {
    return this.userTenantsRepo.findTenantsForUser(userId);
  }

  /**
   * Preview an invitation without accepting it.
   * This is used to show invite details on the accept page.
   * Does not require authentication.
   */
  async previewInvitation(token: string): Promise<{
    valid: boolean;
    tenantName?: string;
    role?: TenantRole;
    expiresAt?: Date;
    status?: 'pending' | 'accepted' | 'expired' | 'revoked';
    message?: string;
  }> {
    if (!token) {
      return { valid: false, message: 'No invitation token provided' };
    }

    try {
      const invite = await this.invitationsRepo.findByToken(token);
      if (!invite) {
        return { valid: false, message: 'This invitation link is invalid or has expired' };
      }

      // Get tenant name
      const tenant = await this.tenantsRepo.findById(invite.tenantId);
      const tenantName = tenant?.name ?? 'Unknown workspace';

      // Check status
      if (invite.status === 'accepted') {
        return {
          valid: false,
          tenantName,
          status: 'accepted',
          message: 'This invitation has already been accepted',
        };
      }

      if (invite.status === 'revoked') {
        return {
          valid: false,
          tenantName,
          status: 'revoked',
          message: 'This invitation has been revoked',
        };
      }

      if (new Date() > invite.expiresAt) {
        return {
          valid: false,
          tenantName,
          status: 'expired',
          expiresAt: invite.expiresAt,
          message: 'This invitation has expired',
        };
      }

      return {
        valid: true,
        tenantName,
        role: invite.role,
        expiresAt: invite.expiresAt,
        status: 'pending',
      };
    } catch (err) {
      this.logger.warn(`Failed to preview invitation: ${err}`);
      return { valid: false, message: 'Unable to verify invitation' };
    }
  }

  /**
   * Helper to get user's role in a tenant.
   */
  private async getUserRole(userId: string, tenantId: string): Promise<TenantRole | null> {
    const membership = await this.userTenantsRepo.findMembership(userId, tenantId);
    return membership?.role ?? null;
  }

  /**
   * Generate a URL-safe slug from a name.
   */
  private generateSlug(name: string): string {
    const base = name
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '')
      .substring(0, 30);

    // Add a short random suffix to ensure uniqueness
    return `${base}-${nanoid(6)}`;
  }
}
