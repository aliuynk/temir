import { IsEnum, IsOptional, IsString, MaxLength } from 'class-validator';

import { RunSurface } from '../../runs/dto/create-run.dto';

/**
 * DTO for creating an install (adding a helper to a workspace).
 * 
 * Note: tenantId is derived from the authenticated user's tenant context
 * via TenantGuard, not from the request body. This ensures proper tenant
 * isolation and prevents cross-tenant attacks.
 */
export class CreateInstallDto {
  @IsString()
  helperId!: string;

  @IsEnum(RunSurface)
  surface!: RunSurface;

  @IsString()
  @IsOptional()
  @MaxLength(100)
  helperVersion?: string;
}

/**
 * Response for install creation.
 */
export interface InstallResponse {
  installId: string;
  tenantId: string;
  helperId: string;
  helperVersion: string;
  surface: RunSurface;
  helperName: string;
  createdAt: string;
}

/**
 * Response for listing installs.
 */
export interface InstallListResponse {
  installs: InstallResponse[];
  total: number;
}

/**
 * DTO for listing installs with filters.
 */
export class ListInstallsQueryDto {
  @IsString()
  tenantId!: string;

  @IsEnum(RunSurface)
  @IsOptional()
  surface?: RunSurface;

  @IsString()
  @IsOptional()
  helperId?: string;
}

