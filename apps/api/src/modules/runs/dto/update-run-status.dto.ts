import { Type } from 'class-transformer';
import {
  IsEnum,
  IsInt,
  IsObject,
  IsOptional,
  IsString,
  Min,
  ValidateNested,
} from 'class-validator';

import { RunStatus } from '../domain/run-status';

export class RunErrorDto {
  @IsString()
  reason!: string;

  @IsString()
  message!: string;

  @IsOptional()
  retryable?: boolean;

  @IsOptional()
  @IsObject()
  details?: Record<string, unknown>;
}

export class UpdateRunStatusDto {
  @IsEnum(RunStatus)
  status!: RunStatus;

  @IsOptional()
  @ValidateNested()
  @Type(() => RunErrorDto)
  error?: RunErrorDto;

  @IsOptional()
  @IsObject()
  outputs?: Record<string, unknown>;

  @IsOptional()
  @IsString()
  receiptId?: string;

  @IsOptional()
  @IsString()
  hostId?: string;

  @IsOptional()
  @IsInt()
  @Min(0)
  platformCostMinor?: number;
}
