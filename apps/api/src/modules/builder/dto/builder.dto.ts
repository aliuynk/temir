import {
  IsString,
  IsNotEmpty,
  IsOptional,
  IsObject,
  ValidateNested,
  IsArray,
  IsBoolean,
  IsEnum,
  Matches,
} from 'class-validator';
import { Type } from 'class-transformer';

/**
 * Builder DTOs for helper creation and management.
 *
 * These DTOs define the contract for the builder API endpoints.
 * The manifest itself is validated using Zod schemas from @ac/schemas
 * for full contract alignment.
 */

// ============================================================================
// Helper Create/Update DTOs
// ============================================================================

export class CreateHelperDto {
  @IsString()
  @IsNotEmpty()
  @Matches(/^[a-z0-9][a-z0-9-]{1,62}[a-z0-9]$/i, {
    message: 'helperId must be 2-64 characters (letters, numbers, hyphens)',
  })
  helperId!: string;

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

export class UpdateHelperDto {
  @IsObject()
  @IsNotEmpty()
  manifest!: Record<string, unknown>;

  @IsBoolean()
  @IsOptional()
  draft?: boolean;
}

export class CreateVersionDto {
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

export class PublishVersionDto {
  @IsBoolean()
  @IsOptional()
  featured?: boolean;
}

// ============================================================================
// Helper Draft DTOs
// ============================================================================

export class SaveDraftDto {
  @IsObject()
  @IsNotEmpty()
  manifest!: Record<string, unknown>;

  @IsString()
  @IsOptional()
  notes?: string;
}

// ============================================================================
// Query DTOs
// ============================================================================

export class ListHelpersQueryDto {
  @IsString()
  @IsNotEmpty()
  tenantId!: string;

  @IsOptional()
  @IsBoolean()
  includeDrafts?: boolean;

  @IsOptional()
  @IsString()
  category?: string;
}

export class ListVersionsQueryDto {
  @IsOptional()
  @IsBoolean()
  includeDrafts?: boolean;
}

// ============================================================================
// Response DTOs
// ============================================================================

export interface HelperSummary {
  helperId: string;
  ownerTenantId: string;
  latestVersion: string | null;
  draftVersion: string | null;
  name: string;
  description: string;
  categories: string[];
  surfaces: string[];
  createdAt: string;
  updatedAt: string;
}

export interface HelperVersionSummary {
  helperId: string;
  version: string;
  status: 'draft' | 'published' | 'deprecated';
  manifest: Record<string, unknown>;
  createdAt: string;
  publishedAt: string | null;
}

export interface HelperDetail {
  helperId: string;
  ownerTenantId: string;
  latestVersion: HelperVersionSummary | null;
  draftVersion: HelperVersionSummary | null;
  versions: HelperVersionSummary[];
  createdAt: string;
  updatedAt: string;
}

export interface CreateHelperResponse {
  helperId: string;
  version: string;
  status: 'draft' | 'published';
  createdAt: string;
}

export interface PublishResponse {
  helperId: string;
  version: string;
  publishedAt: string;
}

// ============================================================================
// Validation DTOs
// ============================================================================

export interface ManifestValidationResult {
  valid: boolean;
  errors: ManifestValidationError[];
  warnings: ManifestValidationWarning[];
}

export interface ManifestValidationError {
  path: string;
  code: string;
  message: string;
}

export interface ManifestValidationWarning {
  path: string;
  code: string;
  message: string;
  suggestion?: string;
}

export class ValidateManifestDto {
  @IsObject()
  @IsNotEmpty()
  manifest!: Record<string, unknown>;
}


