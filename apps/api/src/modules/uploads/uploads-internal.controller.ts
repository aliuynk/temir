import {
  Controller,
  Get,
  Param,
  Query,
  UseGuards,
} from '@nestjs/common';

import { InternalTokenGuard } from '../../common/guards/internal-token.guard';
import { UploadsService } from './uploads.service';

/**
 * Internal controller for file operations.
 *
 * Used by hosts and workers to download files for processing.
 * Protected by internal API token.
 */
@Controller('internal/uploads')
@UseGuards(InternalTokenGuard)
export class UploadsInternalController {
  constructor(private readonly uploadsService: UploadsService) {}

  /**
   * Get download URL for a file.
   *
   * Used by hosts to download input files for processing.
   *
   * @example
   * GET /v1/internal/uploads/upl_xxx/download?tenantId=tenant_xxx
   */
  @Get(':uploadId/download')
  async getDownloadUrl(
    @Param('uploadId') uploadId: string,
    @Query('tenantId') tenantId: string,
    @Query('expirySeconds') expirySeconds: string | undefined,
  ): Promise<{ url: string; expiresAt: string }> {
    const expiry = expirySeconds ? parseInt(expirySeconds, 10) : 3600;
    return this.uploadsService.getDownloadUrl(uploadId, tenantId, expiry);
  }

  /**
   * Get file reference with metadata.
   *
   * @example
   * GET /v1/internal/uploads/upl_xxx/reference?tenantId=tenant_xxx
   */
  @Get(':uploadId/reference')
  async getFileReference(
    @Param('uploadId') uploadId: string,
    @Query('tenantId') tenantId: string,
    @Query('includeUrl') includeUrl: string | undefined,
  ) {
    return this.uploadsService.getFileReference(
      uploadId,
      tenantId,
      includeUrl === 'true',
    );
  }

  /**
   * Resolve file references in run inputs.
   *
   * Takes a map of input name to value, and replaces any
   * "upload:upl_xxx" values with full file references.
   *
   * @example
   * POST /v1/internal/uploads/resolve?tenantId=tenant_xxx
   * { "invoice": "upload:upl_xxx", "notes": "some text" }
   */
  // Note: This would be a POST endpoint, but keeping simple for now
  // The service method can be called directly by RunsService
}

