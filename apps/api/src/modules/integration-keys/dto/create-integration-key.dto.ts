import { IsArray, IsInt, IsOptional, IsString, MaxLength, Min } from 'class-validator';

export class CreateIntegrationKeyDto {
  @IsString()
  @MaxLength(255)
  name!: string;

  @IsArray()
  @IsString({ each: true })
  allowedHelperIds!: string[];

  @IsOptional()
  @IsInt()
  @Min(0)
  dailyBudgetMinor?: number;

  @IsOptional()
  @IsString()
  @MaxLength(3)
  currency?: string;

  /**
   * Actor identity used for run token `user_context.id`.
   *
   * Defaults to `clerk:<userId>` for the creator if omitted.
   */
  @IsOptional()
  @IsString()
  @MaxLength(128)
  actorId?: string;

  @IsOptional()
  @IsString()
  expiresAt?: string;
}

export interface CreateIntegrationKeyResponseDto {
  integrationKeyId: string;
  token: string;
  tokenPrefix: string;
  createdAt: string;
}

