import type { TenantRole } from '../../database/control-db.types';

/**
 * Represents a user's membership in a tenant with their role.
 */
export interface UserTenantMembership {
  userId: string;
  tenantId: string;
  role: TenantRole;
  createdAt: Date;
  updatedAt: Date;
}

/**
 * Tenant context attached to authenticated requests.
 * Available via @TenantContext() decorator in controllers.
 */
export interface TenantContextPayload {
  /** The authenticated user's ID (from Clerk) */
  userId: string;
  /** The tenant ID for this request */
  tenantId: string;
  /** User's role within this tenant */
  role: TenantRole;
  /** All tenants the user has access to (for multi-tenant UIs) */
  memberships: UserTenantMembership[];
}

/**
 * Minimal tenant info for listings and dropdowns.
 */
export interface TenantSummary {
  tenantId: string;
  name: string;
  role: TenantRole;
}

/**
 * Role hierarchy for permission checks.
 * Higher number = more permissions.
 */
export const ROLE_HIERARCHY: Record<TenantRole, number> = {
  viewer: 1,
  member: 2,
  admin: 3,
  owner: 4,
};

/**
 * Check if a role meets the minimum required level.
 */
export function hasMinimumRole(userRole: TenantRole, requiredRole: TenantRole): boolean {
  return ROLE_HIERARCHY[userRole] >= ROLE_HIERARCHY[requiredRole];
}

/**
 * Permission actions that can be checked against roles.
 */
export type TenantAction =
  | 'read' // View tenant data
  | 'run' // Execute helpers
  | 'manage_installs' // Create/modify installs
  | 'manage_members' // Add/remove tenant members
  | 'manage_integrations' // Configure Slack, API keys, etc.
  | 'manage_billing' // Access billing/payments
  | 'delete_tenant'; // Delete the tenant

/**
 * Role to action permission mapping.
 */
export const ROLE_PERMISSIONS: Record<TenantRole, TenantAction[]> = {
  viewer: ['read'],
  member: ['read', 'run'],
  admin: ['read', 'run', 'manage_installs', 'manage_members', 'manage_integrations'],
  owner: [
    'read',
    'run',
    'manage_installs',
    'manage_members',
    'manage_integrations',
    'manage_billing',
    'delete_tenant',
  ],
};

/**
 * Check if a role can perform an action.
 */
export function canPerformAction(role: TenantRole, action: TenantAction): boolean {
  return ROLE_PERMISSIONS[role].includes(action);
}
