import {
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';

import type { TenantRole } from '../../database/control-db.types';
import {
  canPerformAction,
  hasMinimumRole,
  type TenantAction,
  type TenantContextPayload,
  type TenantSummary,
  type UserTenantMembership,
} from './tenant.types';
import { UserTenantsRepository } from './user-tenants.repository';

@Injectable()
export class TenantService {
  private readonly logger = new Logger(TenantService.name);

  constructor(private readonly userTenantsRepo: UserTenantsRepository) {}

  /**
   * Build the full tenant context for an authenticated user.
   * This is called by the TenantGuard to populate request context.
   *
   * @param userId - The authenticated user's ID (from Clerk JWT sub claim)
   * @param requestedTenantId - The tenant ID from the request (param, body, or header)
   * @returns TenantContextPayload with full membership info
   * @throws ForbiddenException if user doesn't have access to the tenant
   */
  async buildTenantContext(
    userId: string,
    requestedTenantId: string,
  ): Promise<TenantContextPayload> {
    // Fetch all memberships in one query for efficiency
    const memberships = await this.userTenantsRepo.findByUserId(userId);

    if (memberships.length === 0) {
      this.logger.warn(`User ${userId} has no tenant memberships`);
      throw new ForbiddenException(
        'You do not have access to any tenants. Please contact your administrator.',
      );
    }

    // Find the specific membership for the requested tenant
    const currentMembership = memberships.find((m) => m.tenantId === requestedTenantId);

    if (!currentMembership) {
      this.logger.warn(
        `User ${userId} attempted to access tenant ${requestedTenantId} without membership`,
      );
      throw new ForbiddenException(
        `You do not have access to tenant ${requestedTenantId}`,
      );
    }

    return {
      userId,
      tenantId: requestedTenantId,
      role: currentMembership.role,
      memberships,
    };
  }

  /**
   * Quick access check without building full context.
   * Use this for internal service calls where you just need a boolean.
   */
  async hasAccess(userId: string, tenantId: string): Promise<boolean> {
    return this.userTenantsRepo.userHasAccess(userId, tenantId);
  }

  /**
   * Get user's role in a specific tenant.
   * Returns null if user is not a member.
   */
  async getUserRole(userId: string, tenantId: string): Promise<TenantRole | null> {
    const membership = await this.userTenantsRepo.findMembership(userId, tenantId);
    return membership?.role ?? null;
  }

  /**
   * Check if user can perform a specific action in a tenant.
   */
  async canPerform(
    userId: string,
    tenantId: string,
    action: TenantAction,
  ): Promise<boolean> {
    const role = await this.getUserRole(userId, tenantId);
    if (!role) return false;
    return canPerformAction(role, action);
  }

  /**
   * Assert that a user can perform an action in a tenant.
   * Throws ForbiddenException if not allowed.
   */
  async assertCanPerform(
    userId: string,
    tenantId: string,
    action: TenantAction,
  ): Promise<void> {
    const role = await this.getUserRole(userId, tenantId);

    if (!role) {
      throw new ForbiddenException(`You do not have access to tenant ${tenantId}`);
    }

    if (!canPerformAction(role, action)) {
      throw new ForbiddenException(
        `You do not have permission to ${action.replace(/_/g, ' ')} in this tenant`,
      );
    }
  }

  /**
   * Get all tenants a user has access to.
   * Used for tenant switcher dropdowns.
   */
  async getTenantsForUser(userId: string): Promise<TenantSummary[]> {
    return this.userTenantsRepo.findTenantsForUser(userId);
  }

  /**
   * Get all members of a tenant.
   * Requires admin or owner role.
   */
  async getTenantMembers(
    requestingUserId: string,
    tenantId: string,
  ): Promise<UserTenantMembership[]> {
    await this.assertCanPerform(requestingUserId, tenantId, 'manage_members');
    return this.userTenantsRepo.findByTenantId(tenantId);
  }

  /**
   * Add a user to a tenant.
   * Requires admin or owner role.
   */
  async addMember(
    requestingUserId: string,
    tenantId: string,
    newUserId: string,
    role: TenantRole,
  ): Promise<UserTenantMembership> {
    await this.assertCanPerform(requestingUserId, tenantId, 'manage_members');

    // Get requesting user's role to enforce hierarchy
    const requestingRole = await this.getUserRole(requestingUserId, tenantId);
    if (!requestingRole) {
      throw new ForbiddenException('You do not have access to this tenant');
    }

    // Can't assign a role higher than your own
    if (!hasMinimumRole(requestingRole, role)) {
      throw new ForbiddenException(
        `You cannot assign the ${role} role as it exceeds your own permissions`,
      );
    }

    return this.userTenantsRepo.create({
      userId: newUserId,
      tenantId,
      role,
    });
  }

  /**
   * Update a member's role in a tenant.
   * Requires admin or owner role.
   */
  async updateMemberRole(
    requestingUserId: string,
    tenantId: string,
    targetUserId: string,
    newRole: TenantRole,
  ): Promise<UserTenantMembership> {
    await this.assertCanPerform(requestingUserId, tenantId, 'manage_members');

    // Get requesting user's role
    const requestingRole = await this.getUserRole(requestingUserId, tenantId);
    if (!requestingRole) {
      throw new ForbiddenException('You do not have access to this tenant');
    }

    // Get target user's current role
    const currentMembership = await this.userTenantsRepo.findMembership(
      targetUserId,
      tenantId,
    );
    if (!currentMembership) {
      throw new NotFoundException(`User ${targetUserId} is not a member of this tenant`);
    }

    // Can't modify someone with equal or higher role (unless you're owner)
    if (requestingRole !== 'owner' && !hasMinimumRole(requestingRole, currentMembership.role)) {
      throw new ForbiddenException(
        'You cannot modify the role of a user with equal or higher permissions',
      );
    }

    // Can't assign a role higher than your own (unless you're owner)
    if (requestingRole !== 'owner' && !hasMinimumRole(requestingRole, newRole)) {
      throw new ForbiddenException(
        `You cannot assign the ${newRole} role as it exceeds your own permissions`,
      );
    }

    const updated = await this.userTenantsRepo.updateRole({
      userId: targetUserId,
      tenantId,
      role: newRole,
    });

    if (!updated) {
      throw new NotFoundException(`User ${targetUserId} is not a member of this tenant`);
    }

    return updated;
  }

  /**
   * Remove a member from a tenant.
   * Requires admin or owner role.
   */
  async removeMember(
    requestingUserId: string,
    tenantId: string,
    targetUserId: string,
  ): Promise<void> {
    await this.assertCanPerform(requestingUserId, tenantId, 'manage_members');

    // Prevent self-removal if you're the only owner
    if (requestingUserId === targetUserId) {
      const members = await this.userTenantsRepo.findByTenantId(tenantId);
      const owners = members.filter((m) => m.role === 'owner');
      const onlyOwner = owners[0];
      if (owners.length === 1 && onlyOwner && onlyOwner.userId === requestingUserId) {
        throw new ForbiddenException(
          'You cannot remove yourself as the only owner. Transfer ownership first.',
        );
      }
    }

    // Get requesting user's role
    const requestingRole = await this.getUserRole(requestingUserId, tenantId);
    if (!requestingRole) {
      throw new ForbiddenException('You do not have access to this tenant');
    }

    // Get target user's role
    const targetMembership = await this.userTenantsRepo.findMembership(
      targetUserId,
      tenantId,
    );
    if (!targetMembership) {
      throw new NotFoundException(`User ${targetUserId} is not a member of this tenant`);
    }

    // Can't remove someone with equal or higher role (unless you're owner)
    if (
      requestingRole !== 'owner' &&
      !hasMinimumRole(requestingRole, targetMembership.role)
    ) {
      throw new ForbiddenException(
        'You cannot remove a user with equal or higher permissions',
      );
    }

    const removed = await this.userTenantsRepo.remove(targetUserId, tenantId);
    if (!removed) {
      throw new NotFoundException(`User ${targetUserId} is not a member of this tenant`);
    }
  }
}

