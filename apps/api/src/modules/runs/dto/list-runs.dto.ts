import { Type } from 'class-transformer';
import { IsEnum, IsOptional, IsInt, Min, Max, IsString, IsDateString } from 'class-validator';

import { RunStatus } from '../domain/run-status';

/**
 * Query parameters for listing runs with pagination and filtering.
 * Follows cursor-based pagination for scalability.
 */
export class ListRunsQueryDto {
  @IsString()
  tenantId!: string;

  @IsOptional()
  @IsString()
  helperId?: string;

  @IsOptional()
  @IsString()
  installId?: string;

  @IsOptional()
  @IsEnum(RunStatus)
  status?: RunStatus;

  @IsOptional()
  @IsString()
  surface?: string;

  @IsOptional()
  @IsDateString()
  startDate?: string;

  @IsOptional()
  @IsDateString()
  endDate?: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  limit?: number = 20;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  offset?: number = 0;

  @IsOptional()
  @IsString()
  sortBy?: 'createdAt' | 'updatedAt' | 'status' = 'createdAt';

  @IsOptional()
  @IsString()
  sortOrder?: 'asc' | 'desc' = 'desc';
}

/**
 * Response for runs list endpoint.
 */
export interface ListRunsResponseDto {
  runs: RunSummaryDto[];
  total: number;
  limit: number;
  offset: number;
  hasMore: boolean;
}

/**
 * Summary representation of a run for list views.
 * Excludes large fields like inputs/outputs for performance.
 */
export interface RunSummaryDto {
  runId: string;
  tenantId: string;
  installId: string;
  helperId: string;
  helperVersion: string;
  helperName?: string;
  surface: string;
  status: string;
  priceMinor: number;
  currency: string;
  receiptId: string | null;
  createdAt: string;
  updatedAt: string;
  durationMs?: number;
  error?: {
    code?: string;
    message?: string;
  } | null;
}
