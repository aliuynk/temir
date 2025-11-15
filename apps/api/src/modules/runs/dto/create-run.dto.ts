import { Type } from 'class-transformer';
import {
  IsEnum,
  IsInt,
  IsObject,
  IsOptional,
  IsString,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';

export enum RunSource {
  N8N = 'n8n',
  OpenAI = 'openai_workflow',
  ExternalHttp = 'external_http',
  HuggingFace = 'huggingface_model',
}

export enum RunSurface {
  Slack = 'slack',
  Hosted = 'hosted',
  Embed = 'embed',
  Api = 'api',
  Console = 'console',
}

export class ResaleConfigDto {
  @IsOptional()
  @IsInt()
  @Min(0)
  minPriceMinor?: number;
}

export class CreateRunDto {
  @IsString()
  @MaxLength(64)
  installId!: string;

  @IsString()
  @MaxLength(64)
  helperId!: string;

  @IsString()
  @MaxLength(32)
  helperVersion!: string;

  @IsEnum(RunSource)
  source!: RunSource;

  @IsOptional()
  @IsEnum(RunSurface)
  surface?: RunSurface;

  @IsInt()
  @Min(0)
  priceMinor!: number;

  @IsOptional()
  @IsString()
  @MaxLength(3)
  currency?: string;

  @ValidateNested()
  @Type(() => ResaleConfigDto)
  @IsOptional()
  resale?: ResaleConfigDto;

  @IsObject()
  @IsOptional()
  inputs?: Record<string, unknown>;

  @IsObject()
  @IsOptional()
  metadata?: Record<string, unknown>;
}
