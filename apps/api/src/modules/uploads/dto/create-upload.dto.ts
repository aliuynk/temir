import { IsString, IsInt, IsOptional, MaxLength, Min, Max } from 'class-validator';

/**
 * Request to create a presigned upload URL.
 */
export class CreateUploadDto {
  /**
   * Tenant ID for ownership.
   */
  @IsString()
  @MaxLength(64)
  tenantId!: string;

  /**
   * Original filename.
   */
  @IsString()
  @MaxLength(255)
  filename!: string;

  /**
   * MIME type of the file.
   */
  @IsString()
  @MaxLength(128)
  mimeType!: string;

  /**
   * File size in bytes.
   */
  @IsInt()
  @Min(1)
  @Max(512 * 1024 * 1024) // 512 MB
  sizeBytes!: number;

  /**
   * Optional run ID if upload is for a specific run.
   */
  @IsOptional()
  @IsString()
  @MaxLength(64)
  runId?: string;

  /**
   * Optional manifest input name this upload is for.
   */
  @IsOptional()
  @IsString()
  @MaxLength(64)
  inputName?: string;
}

/**
 * Response with presigned upload URL.
 */
export class CreateUploadResponseDto {
  uploadId!: string;
  presignedUrl!: string;
  expiresAt!: string;
  storageKey!: string;
  maxSizeBytes!: number;
}

