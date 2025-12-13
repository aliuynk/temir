import { IsOptional, IsString, MaxLength } from 'class-validator';

export class CancelRunDto {
  @IsOptional()
  @IsString()
  @MaxLength(500)
  reason?: string;
}

export interface CancelRunResponseDto {
  runId: string;
  status: string;
  cancelRequested: boolean;
}

