import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';

import { ClerkAuthGuard } from '../auth/clerk-auth.guard';
import {
  TenantGuard,
  TenantContext,
  TenantParam,
  RequiresTenantAction,
  type TenantContextPayload,
} from '../tenant';

import { CreateUploadDto, CreateUploadResponseDto } from './dto/create-upload.dto';
import { UploadsService, Upload, FileReference } from './uploads.service';

/**
 * Controller for file uploads.
 *
 * Provides endpoints for:
 * - Creating presigned upload URLs
 * - Confirming uploads after S3 upload
 * - Getting download URLs
 * - Managing uploads
 *
 * All endpoints require authentication and tenant context.
 */
@Controller('uploads')
@UseGuards(ClerkAuthGuard, TenantGuard)
export class UploadsController {
  constructor(private readonly uploadsService: UploadsService) {}

  /**
   * Create a presigned URL for file upload.
   *
   * Client workflow:
   * 1. Call this endpoint to get a presigned URL
   * 2. Upload file directly to S3 using the presigned URL
   * 3. Call POST /uploads/:id/confirm to finalize
   *
   * @example
   * POST /v1/uploads/presign
   * {
   *   "tenantId": "tenant_xxx",
   *   "filename": "invoice.pdf",
   *   "mimeType": "application/pdf",
   *   "sizeBytes": 102400
   * }
   */
  @Post('presign')
  @TenantParam('tenantId')
  async createPresignedUrl(
    @Body() dto: CreateUploadDto,
    @TenantContext() ctx: TenantContextPayload,
  ): Promise<CreateUploadResponseDto> {
    return this.uploadsService.createUpload({
      tenantId: ctx.tenantId,
      userId: ctx.userId,
      filename: dto.filename,
      mimeType: dto.mimeType,
      sizeBytes: dto.sizeBytes,
      runId: dto.runId,
      inputName: dto.inputName,
    });
  }

  /**
   * Confirm an upload after client has uploaded to S3.
   *
   * This verifies the file exists, computes SHA-256 hash, and marks as ready.
   *
   * @example
   * POST /v1/uploads/upl_xxx/confirm?tenantId=tenant_xxx
   */
  @Post(':uploadId/confirm')
  @TenantParam('tenantId')
  async confirmUpload(
    @Param('uploadId') uploadId: string,
    @Query('tenantId') _tenantId: string,
    @TenantContext() ctx: TenantContextPayload,
  ): Promise<Upload> {
    return this.uploadsService.confirmUpload(uploadId, ctx.tenantId);
  }

  /**
   * Get upload metadata.
   *
   * @example
   * GET /v1/uploads/upl_xxx?tenantId=tenant_xxx
   */
  @Get(':uploadId')
  @TenantParam('tenantId')
  async getUpload(
    @Param('uploadId') uploadId: string,
    @Query('tenantId') _tenantId: string,
    @TenantContext() ctx: TenantContextPayload,
  ): Promise<Upload> {
    return this.uploadsService.getUpload(uploadId, ctx.tenantId);
  }

  /**
   * Get a presigned download URL.
   *
   * @example
   * GET /v1/uploads/upl_xxx/download?tenantId=tenant_xxx
   */
  @Get(':uploadId/download')
  @TenantParam('tenantId')
  async getDownloadUrl(
    @Param('uploadId') uploadId: string,
    @Query('tenantId') _tenantId: string,
    @Query('expirySeconds') expirySeconds: string | undefined,
    @TenantContext() ctx: TenantContextPayload,
  ): Promise<{ url: string; expiresAt: string }> {
    const expiry = expirySeconds ? parseInt(expirySeconds, 10) : undefined;
    return this.uploadsService.getDownloadUrl(uploadId, ctx.tenantId, expiry);
  }

  /**
   * Get file reference for run input.
   *
   * Returns the structured reference that can be used in run inputs.
   *
   * @example
   * GET /v1/uploads/upl_xxx/reference?tenantId=tenant_xxx
   */
  @Get(':uploadId/reference')
  @TenantParam('tenantId')
  async getFileReference(
    @Param('uploadId') uploadId: string,
    @Query('tenantId') _tenantId: string,
    @Query('includeUrl') includeUrl: string | undefined,
    @TenantContext() ctx: TenantContextPayload,
  ): Promise<FileReference> {
    return this.uploadsService.getFileReference(
      uploadId,
      ctx.tenantId,
      includeUrl === 'true',
    );
  }

  /**
   * Delete an upload.
   *
   * Only allowed for pending/expired uploads or uploads not linked to runs.
   *
   * @example
   * DELETE /v1/uploads/upl_xxx?tenantId=tenant_xxx
   */
  @Delete(':uploadId')
  @TenantParam('tenantId')
  @RequiresTenantAction('manage_installs')
  async deleteUpload(
    @Param('uploadId') uploadId: string,
    @Query('tenantId') _tenantId: string,
    @TenantContext() ctx: TenantContextPayload,
  ): Promise<{ deleted: boolean }> {
    await this.uploadsService.deleteUpload(uploadId, ctx.tenantId);
    return { deleted: true };
  }
}

