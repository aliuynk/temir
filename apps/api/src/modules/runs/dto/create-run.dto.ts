import { Transform, Type } from 'class-transformer';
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
  @Transform(({ value, obj }) => value ?? obj.min_price_minor)
  minPriceMinor?: number;
}

export class CreateRunDto {
  /**
   * Tenant ID for the run. Used for tenant isolation.
   * Must match the install's tenant.
   */
  @IsString()
  @MaxLength(64)
  @Transform(({ value, obj }) => value ?? obj.tenant_id)
  tenantId!: string;

  @IsString()
  @MaxLength(64)
  @Transform(({ value, obj }) => value ?? obj.install_id)
  installId!: string;

  @IsString()
  @MaxLength(64)
  @Transform(({ value, obj }) => value ?? obj.helper_id)
  helperId!: string;

  @IsString()
  @MaxLength(32)
  @Transform(({ value, obj }) => value ?? obj.helper_version)
  helperVersion!: string;

  @IsEnum(RunSource)
  source!: RunSource;

  @IsOptional()
  @IsEnum(RunSurface)
  surface?: RunSurface;

  @IsInt()
  @Min(0)
  @Transform(({ value, obj }) => value ?? obj.price_minor)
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
