import { Transform, Type } from 'class-transformer';
import {
  IsEnum,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
} from 'class-validator';

import { RunSurface } from '../../runs/dto/create-run.dto';

const MODEL_TYPES = [
  'text-to-text',
  'text-to-image',
  'text-to-video',
  'text-to-audio',
  'text-to-3d',
  'text-to-code',
  'image-to-text',
  'image-to-image',
  'audio-to-text',
  'video-to-text',
  'multimodal',
  'interactive',
  'structured',
  'generative',
] as const;

const INTERACTION_MODES = [
  'request_response',
  'streaming',
  'progressive',
  'bidirectional',
  'async',
  'batch',
] as const;

export class DiscoverAgentsQueryDto {
  @IsString()
  tenantId!: string;

  @IsOptional()
  @IsString()
  @MaxLength(64)
  @Transform(({ value, obj }) => value ?? obj.caller_helper_id)
  callerHelperId?: string;

  @IsOptional()
  @IsString()
  category?: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  @Transform(({ value, obj }) => value ?? obj.budget_max_minor)
  budgetMaxMinor?: number;

  @IsOptional()
  @IsEnum(RunSurface)
  surface?: RunSurface;

  @IsOptional()
  @IsIn(MODEL_TYPES)
  modelType?: (typeof MODEL_TYPES)[number];

  @IsOptional()
  @IsString()
  inputType?: string;

  @IsOptional()
  @IsString()
  outputType?: string;

  @IsOptional()
  @IsIn(INTERACTION_MODES)
  interactionMode?: (typeof INTERACTION_MODES)[number];

  @IsOptional()
  @IsIn(['true', 'false'])
  supportsStreaming?: 'true' | 'false';

  @IsOptional()
  @IsIn(['true', 'false'])
  supportsInteraction?: 'true' | 'false';

  @IsOptional()
  @IsString()
  provider?: string;

  @IsOptional()
  @IsString()
  q?: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  limit?: number;
}
