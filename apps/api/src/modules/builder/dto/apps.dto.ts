import { IsBoolean, IsNotEmpty, IsObject, IsOptional, IsString, Matches } from 'class-validator';

/**
 * Builder DTOs for declarative app creation and management.
 *
 * The app manifest is validated using Zod schemas from @temir/schemas
 * (temir.app.v1) to keep platform contracts consistent.
 */

// ============================================================================
// App Create/Update DTOs
// ============================================================================

export class CreateAppDto {
  @IsString()
  @IsNotEmpty()
  @Matches(/^[a-z0-9][a-z0-9-]{1,62}[a-z0-9]$/i, {
    message: 'appId must be 2-64 characters (letters, numbers, hyphens)',
  })
  appId!: string;

  @IsString()
  @IsNotEmpty()
  tenantId!: string;

  @IsObject()
  @IsNotEmpty()
  manifest!: Record<string, unknown>;

  @IsBoolean()
  @IsOptional()
  draft?: boolean;
}

export class UpdateAppDto {
  @IsObject()
  @IsNotEmpty()
  manifest!: Record<string, unknown>;

  @IsBoolean()
  @IsOptional()
  draft?: boolean;
}

export class CreateAppVersionDto {
  @IsString()
  @IsNotEmpty()
  version!: string;

  @IsObject()
  @IsNotEmpty()
  manifest!: Record<string, unknown>;

  @IsBoolean()
  @IsOptional()
  publish?: boolean;
}

export class PublishAppVersionDto {
  @IsBoolean()
  @IsOptional()
  featured?: boolean;
}

// ============================================================================
// Validation DTOs
// ============================================================================

export class ValidateAppManifestDto {
  @IsObject()
  @IsNotEmpty()
  manifest!: Record<string, unknown>;
}

// ============================================================================
// Response DTOs
// ============================================================================

export interface AppSummary {
  appId: string;
  ownerTenantId: string;
  latestVersion: string | null;
  name: string;
  description: string;
  surfaces: string[];
  createdAt: string;
  updatedAt: string;
}

export interface AppVersionSummary {
  appId: string;
  version: string;
  status: 'draft' | 'published' | 'deprecated';
  manifest: Record<string, unknown>;
  createdAt: string;
  publishedAt: string | null;
}

export interface AppDetail {
  appId: string;
  ownerTenantId: string;
  latestVersion: AppVersionSummary | null;
  versions: AppVersionSummary[];
  createdAt: string;
  updatedAt: string;
}

export interface CreateAppResponse {
  appId: string;
  version: string;
  status: 'draft' | 'published';
  createdAt: string;
}

export interface PublishAppResponse {
  appId: string;
  version: string;
  publishedAt: string;
}
