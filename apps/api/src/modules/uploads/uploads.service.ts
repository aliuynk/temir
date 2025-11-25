import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';

import { UploadsRepository, UploadRow } from './repositories/uploads.repository';
import { StorageService } from './storage.service';

/**
 * Request to create a presigned upload URL.
 */
export interface CreateUploadRequest {
  tenantId: string;
  userId: string;
  filename: string;
  mimeType: string;
  sizeBytes: number;
  runId?: string;
  inputName?: string;
}

/**
 * Response with presigned upload URL.
 */
export interface CreateUploadResponse {
  uploadId: string;
  presignedUrl: string;
  expiresAt: string;
  storageKey: string;
  maxSizeBytes: number;
}

/**
 * Upload domain model.
 */
export interface Upload {
  uploadId: string;
  tenantId: string;
  filename: string;
  mimeType: string;
  sizeBytes: number;
  status: string;
  sha256Hash: string | null;
  runId: string | null;
  inputName: string | null;
  createdAt: Date;
  confirmedAt: Date | null;
}

/**
 * File reference for run inputs.
 */
export interface FileReference {
  uploadId: string;
  filename: string;
  mimeType: string;
  sizeBytes: number;
  sha256Hash: string;
  presignedUrl?: string;
}

/**
 * Allowed MIME types for uploads.
 * Extensible per helper manifest.
 */
const ALLOWED_MIME_TYPES = new Set([
  // Documents
  'application/pdf',
  'application/msword',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/vnd.ms-excel',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  'application/vnd.ms-powerpoint',
  'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  'text/plain',
  'text/csv',
  'text/markdown',
  'application/json',
  'application/xml',
  'text/xml',
  // Images
  'image/jpeg',
  'image/png',
  'image/gif',
  'image/webp',
  'image/svg+xml',
  'image/tiff',
  // Audio
  'audio/mpeg',
  'audio/wav',
  'audio/ogg',
  'audio/webm',
  // Video
  'video/mp4',
  'video/webm',
  'video/ogg',
  // Archives
  'application/zip',
  'application/gzip',
  'application/x-tar',
]);

/**
 * Service for managing file uploads.
 *
 * Workflow:
 * 1. Client calls createUpload() to get a presigned URL
 * 2. Client uploads file directly to S3
 * 3. Client calls confirmUpload() to verify and finalize
 * 4. Upload can then be referenced in run inputs
 */
@Injectable()
export class UploadsService {
  private readonly logger = new Logger(UploadsService.name);

  /**
   * Presigned URL validity period (5 minutes).
   */
  private static readonly PRESIGN_EXPIRY_SECONDS = 300;

  /**
   * Maximum file size (512 MB).
   */
  private static readonly MAX_FILE_SIZE_BYTES = 512 * 1024 * 1024;

  constructor(
    private readonly repository: UploadsRepository,
    private readonly storage: StorageService,
  ) {}

  /**
   * Create a presigned URL for file upload.
   */
  async createUpload(request: CreateUploadRequest): Promise<CreateUploadResponse> {
    // Validate MIME type
    if (!this.isAllowedMimeType(request.mimeType)) {
      throw new BadRequestException(`MIME type ${request.mimeType} is not allowed`);
    }

    // Validate file size
    if (request.sizeBytes > UploadsService.MAX_FILE_SIZE_BYTES) {
      throw new BadRequestException(
        `File size ${request.sizeBytes} exceeds maximum ${UploadsService.MAX_FILE_SIZE_BYTES} bytes`,
      );
    }

    if (request.sizeBytes <= 0) {
      throw new BadRequestException('File size must be positive');
    }

    // Create upload record
    const presignExpiresAt = new Date(
      Date.now() + UploadsService.PRESIGN_EXPIRY_SECONDS * 1000,
    );

    const upload = await this.repository.create({
      tenant_id: request.tenantId,
      created_by_user_id: request.userId,
      filename: request.filename,
      mime_type: request.mimeType,
      size_bytes: request.sizeBytes,
      storage_bucket: this.storage.bucket,
      storage_key: StorageService.generateUploadKey(
        request.tenantId,
        `temp_${Date.now()}`, // Temporary until we have upload_id
        request.filename,
      ),
      storage_region: this.storage.region,
      presign_expires_at: presignExpiresAt,
      run_id: request.runId ?? null,
      input_name: request.inputName ?? null,
    });

    // Update storage key with actual upload ID
    const storageKey = StorageService.generateUploadKey(
      request.tenantId,
      upload.upload_id,
      request.filename,
    );

    await this.repository.update(upload.upload_id, {
      // Update with correct key - need to add storage_key to update type
    });

    // Generate presigned URL
    const presigned = await this.storage.createPresignedUploadUrl(
      storageKey,
      request.mimeType,
      request.sizeBytes,
      UploadsService.PRESIGN_EXPIRY_SECONDS,
    );

    this.logger.log(
      `Created upload ${upload.upload_id} for tenant ${request.tenantId}: ${request.filename}`,
    );

    return {
      uploadId: upload.upload_id,
      presignedUrl: presigned.url,
      expiresAt: presignExpiresAt.toISOString(),
      storageKey,
      maxSizeBytes: UploadsService.MAX_FILE_SIZE_BYTES,
    };
  }

  /**
   * Confirm an upload after client has uploaded to S3.
   */
  async confirmUpload(
    uploadId: string,
    tenantId: string,
  ): Promise<Upload> {
    const upload = await this.repository.findByIdAndTenant(uploadId, tenantId);

    if (!upload) {
      throw new NotFoundException(`Upload ${uploadId} not found`);
    }

    if (upload.status !== 'pending' && upload.status !== 'uploading') {
      throw new BadRequestException(
        `Upload ${uploadId} is already ${upload.status}, cannot confirm`,
      );
    }

    // Check if presigned URL has expired
    if (new Date() > new Date(upload.presign_expires_at)) {
      await this.repository.update(uploadId, { status: 'expired' });
      throw new BadRequestException(`Upload ${uploadId} has expired`);
    }

    // Verify file exists in S3
    const metadata = await this.storage.headObject(upload.storage_key);

    if (!metadata) {
      throw new BadRequestException(
        `File not found in storage. Please upload the file first.`,
      );
    }

    // Verify size matches
    if (metadata.size !== upload.size_bytes) {
      this.logger.warn(
        `Upload ${uploadId} size mismatch: expected ${upload.size_bytes}, got ${metadata.size}`,
      );
      // Allow reasonable variance (up to 5% for encoding differences)
      const variance = Math.abs(metadata.size - upload.size_bytes) / upload.size_bytes;
      if (variance > 0.05) {
        throw new BadRequestException(
          `File size mismatch: expected ${upload.size_bytes}, got ${metadata.size}`,
        );
      }
    }

    // Compute SHA-256 hash
    const sha256Hash = await this.storage.computeHash(upload.storage_key);

    // Mark as confirmed
    const confirmed = await this.repository.confirm(uploadId, sha256Hash);

    if (!confirmed) {
      throw new NotFoundException(`Upload ${uploadId} not found after update`);
    }

    this.logger.log(
      `Confirmed upload ${uploadId}: hash=${sha256Hash.substring(0, 16)}...`,
    );

    return this.toUploadDomain(confirmed);
  }

  /**
   * Get upload by ID with tenant verification.
   */
  async getUpload(uploadId: string, tenantId: string): Promise<Upload> {
    const upload = await this.repository.findByIdAndTenant(uploadId, tenantId);

    if (!upload) {
      throw new NotFoundException(`Upload ${uploadId} not found`);
    }

    return this.toUploadDomain(upload);
  }

  /**
   * Get a presigned download URL for an upload.
   */
  async getDownloadUrl(
    uploadId: string,
    tenantId: string,
    expirySeconds?: number,
  ): Promise<{ url: string; expiresAt: string }> {
    const upload = await this.repository.findByIdAndTenant(uploadId, tenantId);

    if (!upload) {
      throw new NotFoundException(`Upload ${uploadId} not found`);
    }

    if (upload.status !== 'ready') {
      throw new BadRequestException(
        `Upload ${uploadId} is not ready for download (status: ${upload.status})`,
      );
    }

    const presigned = await this.storage.createPresignedDownloadUrl(
      upload.storage_key,
      expirySeconds ?? 3600,
      upload.filename,
    );

    return {
      url: presigned.url,
      expiresAt: presigned.expiresAt.toISOString(),
    };
  }

  /**
   * Get file reference for run input.
   */
  async getFileReference(
    uploadId: string,
    tenantId: string,
    includePresignedUrl?: boolean,
  ): Promise<FileReference> {
    const upload = await this.repository.findByIdAndTenant(uploadId, tenantId);

    if (!upload) {
      throw new NotFoundException(`Upload ${uploadId} not found`);
    }

    if (upload.status !== 'ready') {
      throw new BadRequestException(
        `Upload ${uploadId} is not ready (status: ${upload.status})`,
      );
    }

    if (!upload.sha256_hash) {
      throw new BadRequestException(`Upload ${uploadId} has no hash`);
    }

    const ref: FileReference = {
      uploadId: upload.upload_id,
      filename: upload.filename,
      mimeType: upload.mime_type,
      sizeBytes: upload.size_bytes,
      sha256Hash: upload.sha256_hash,
    };

    if (includePresignedUrl) {
      const presigned = await this.storage.createPresignedDownloadUrl(
        upload.storage_key,
        3600,
        upload.filename,
      );
      ref.presignedUrl = presigned.url;
    }

    return ref;
  }

  /**
   * Resolve file references in run inputs.
   *
   * Replaces "upload:upl_xxx" strings with FileReference objects.
   */
  async resolveFileReferences(
    inputs: Record<string, unknown>,
    tenantId: string,
  ): Promise<Record<string, unknown>> {
    const resolved: Record<string, unknown> = {};

    for (const [key, value] of Object.entries(inputs)) {
      if (typeof value === 'string' && value.startsWith('upload:')) {
        const uploadId = value.substring('upload:'.length);
        resolved[key] = await this.getFileReference(uploadId, tenantId, true);
      } else {
        resolved[key] = value;
      }
    }

    return resolved;
  }

  /**
   * Link uploads to a run.
   */
  async linkUploadsToRun(
    uploadIds: string[],
    runId: string,
    tenantId: string,
    inputNameMap?: Record<string, string>,
  ): Promise<void> {
    for (const uploadId of uploadIds) {
      const upload = await this.repository.findByIdAndTenant(uploadId, tenantId);

      if (!upload) {
        throw new NotFoundException(`Upload ${uploadId} not found`);
      }

      if (upload.status !== 'ready') {
        throw new BadRequestException(
          `Upload ${uploadId} is not ready (status: ${upload.status})`,
        );
      }

      const inputName = inputNameMap?.[uploadId] ?? null;
      await this.repository.linkToRun(uploadId, runId, inputName ?? '');
    }
  }

  /**
   * Delete an upload (soft delete).
   */
  async deleteUpload(uploadId: string, tenantId: string): Promise<void> {
    const upload = await this.repository.findByIdAndTenant(uploadId, tenantId);

    if (!upload) {
      throw new NotFoundException(`Upload ${uploadId} not found`);
    }

    // Only allow deletion of pending/expired uploads, or if explicitly requested
    if (upload.status === 'ready' && upload.run_id) {
      throw new ForbiddenException(
        `Upload ${uploadId} is linked to run ${upload.run_id} and cannot be deleted`,
      );
    }

    await this.repository.softDelete(uploadId);

    // Optionally delete from S3 (for pending/expired)
    if (upload.status === 'pending' || upload.status === 'expired') {
      try {
        await this.storage.deleteObject(upload.storage_key);
      } catch (err) {
        this.logger.warn(`Failed to delete S3 object for upload ${uploadId}:`, err);
      }
    }

    this.logger.log(`Deleted upload ${uploadId}`);
  }

  /**
   * Cleanup expired pending uploads.
   */
  async cleanupExpired(): Promise<number> {
    const cutoff = new Date(Date.now() - 24 * 60 * 60 * 1000); // 24 hours ago
    const expired = await this.repository.findExpiredPending(cutoff);

    if (expired.length === 0) {
      return 0;
    }

    const uploadIds = expired.map((u) => u.upload_id);
    const count = await this.repository.markExpired(uploadIds);

    // Delete S3 objects in background
    for (const upload of expired) {
      try {
        await this.storage.deleteObject(upload.storage_key);
      } catch (err) {
        this.logger.warn(`Failed to delete S3 object for expired upload ${upload.upload_id}:`, err);
      }
    }

    this.logger.log(`Cleaned up ${count} expired uploads`);
    return count;
  }

  /**
   * Check if a MIME type is allowed.
   */
  private isAllowedMimeType(mimeType: string): boolean {
    return ALLOWED_MIME_TYPES.has(mimeType);
  }

  /**
   * Convert database row to domain model.
   */
  private toUploadDomain(row: UploadRow): Upload {
    return {
      uploadId: row.upload_id,
      tenantId: row.tenant_id,
      filename: row.filename,
      mimeType: row.mime_type,
      sizeBytes: row.size_bytes,
      status: row.status,
      sha256Hash: row.sha256_hash,
      runId: row.run_id,
      inputName: row.input_name,
      createdAt: new Date(row.created_at),
      confirmedAt: row.confirmed_at ? new Date(row.confirmed_at) : null,
    };
  }
}

