import { IsEmail, IsEnum, IsOptional, IsString, MaxLength, MinLength } from 'class-validator';

import type { TenantRole } from '../../../database/control-db.types';

/**
 * DTO for creating a new tenant.
 */
export class CreateTenantDto {
  @IsString()
  @MinLength(2)
  @MaxLength(100)
  name!: string;

  @IsString()
  @MinLength(2)
  @MaxLength(50)
  @IsOptional()
  slug?: string;
}

/**
 * DTO for updating a tenant.
 */
export class UpdateTenantDto {
  @IsString()
  @MinLength(2)
  @MaxLength(100)
  @IsOptional()
  name?: string;
}

/**
 * DTO for inviting a user to a tenant.
 */
export class InviteMemberDto {
  @IsEmail()
  email!: string;

  @IsEnum(['owner', 'admin', 'member', 'viewer'])
  role!: TenantRole;

  @IsString()
  @IsOptional()
  @MaxLength(500)
  message?: string;
}

/**
 * DTO for accepting an invitation.
 */
export class AcceptInviteDto {
  @IsString()
  token!: string;
}

/**
 * Response for tenant creation.
 */
export interface CreateTenantResponse {
  tenantId: string;
  name: string;
  slug: string;
  role: TenantRole;
  createdAt: Date;
}

/**
 * Response for tenant details.
 */
export interface TenantDetailsResponse {
  tenantId: string;
  name: string;
  slug: string;
  createdAt: Date;
  memberCount: number;
  currentUserRole: TenantRole;
}

/**
 * Response for invitation creation.
 * 
 * Note: `token` is only included when creating a new invitation.
 * It should be sent to the invitee via email and is not stored in plain text.
 */
export interface InviteResponse {
  inviteId: string;
  email: string;
  role: TenantRole;
  expiresAt: Date;
  status: 'pending' | 'accepted' | 'expired' | 'revoked';
  /** 
   * The invitation token (only returned on creation).
   * This is the secret that the invitee uses to accept the invitation.
   * Send this to the invitee's email address.
   */
  token?: string;
  /**
   * The full invitation URL (only returned on creation).
   * This is a convenience field that includes the token in a ready-to-use URL.
   */
  inviteUrl?: string;
}

/**
 * Response for onboarding status.
 */
export interface OnboardingStatusResponse {
  hasAnyTenant: boolean;
  tenants: Array<{
    tenantId: string;
    name: string;
    role: TenantRole;
  }>;
  pendingInvites: Array<{
    inviteId: string;
    tenantName: string;
    role: TenantRole;
    invitedBy: string;
    expiresAt: Date;
    token?: string;
  }>;
}
