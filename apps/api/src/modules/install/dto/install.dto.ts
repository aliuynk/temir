import {
  IsEnum,
  IsOptional,
  IsString,
  MaxLength,
  IsInt,
  Min,
  Max,
  IsDateString,
  ValidateNested,
} from 'class-validator';
import { Type } from 'class-transformer';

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
 * Trial configuration for install pricing.
 */
export class InstallTrialConfigDto {
  @IsInt()
  @Min(1)
  @Max(1000000)
  @IsOptional()
  runsLimit?: number;

  @IsInt()
  @Min(1)
  @Max(100000000) // $1M in cents
  @IsOptional()
  creditsLimitMinor?: number;

  @IsDateString()
  @IsOptional()
  until?: string;
}

/**
 * DTO for updating install pricing configuration.
 */
export class UpdateInstallPricingDto {
  @IsEnum(['free', 'trial', 'paid'])
  mode!: 'free' | 'trial' | 'paid';

  @IsInt()
  @Min(0)
  @Max(100000000) // $1M in cents
  @IsOptional()
  paidPriceMinor?: number;

  @IsString()
  @IsOptional()
  @MaxLength(3)
  currency?: string;

  @ValidateNested()
  @Type(() => InstallTrialConfigDto)
  @IsOptional()
  trial?: InstallTrialConfigDto;
}

/**
 * Install pricing as returned in responses.
 */
export interface InstallPricingResponse {
  mode: 'free' | 'trial' | 'paid';
  paidPriceMinor?: number;
  currency: string;
  trial?: {
    runsLimit?: number;
    creditsLimitMinor?: number;
    until?: string;
  };
}

/**
 * Trial usage tracking.
 */
export interface TrialUsageResponse {
  runsUsed: number;
  creditsUsedMinor: number;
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
  pricing?: InstallPricingResponse;
  trialUsage?: TrialUsageResponse;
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

