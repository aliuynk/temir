import { createHash } from 'crypto';
import type { Readable } from 'stream';

import {
  S3Client,
  PutObjectCommand,
  GetObjectCommand,
  HeadObjectCommand,
  DeleteObjectCommand,
  type GetObjectCommandInput,
} from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import type { OnModuleInit } from '@nestjs/common';
import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
/**
 * Presigned URL result.
 */
export interface PresignedUploadUrl {
  url: string;
  key: string;
  bucket: string;
  expiresAt: Date;
  fields?: Record<string, string>; // For POST-based uploads
}

export interface PresignedDownloadUrl {
  url: string;
  expiresAt: Date;
}

export interface StorageObjectMetadata {
  key: string;
  bucket: string;
  size: number;
  contentType: string;
  etag: string;
  lastModified: Date;
}

/**
 * Configuration for storage service.
 */
interface StorageConfig {
  bucket: string;
  region: string;
  endpoint?: string; // For S3-compatible services (MinIO, R2, etc.)
  forcePathStyle?: boolean;
  accessKeyId?: string;
  secretAccessKey?: string;
}

/**
 * S3-compatible storage service for file uploads.
 *
 * Supports:
 * - AWS S3
 * - MinIO (local development)
 * - Cloudflare R2
 * - DigitalOcean Spaces
 *
 * Key features:
 * - Presigned URLs for direct client uploads
 * - SHA-256 hash computation for integrity
 * - Tenant-scoped paths
 * - Configurable expiry times
 */
@Injectable()
export class StorageService implements OnModuleInit {
  private readonly logger = new Logger(StorageService.name);
  private client!: S3Client;
  private config!: StorageConfig;

  /**
   * Default presigned URL expiry (5 minutes for uploads).
   */
  private static readonly DEFAULT_UPLOAD_EXPIRY_SECONDS = 300;

  /**
   * Default presigned URL expiry for downloads (1 hour).
   */
  private static readonly DEFAULT_DOWNLOAD_EXPIRY_SECONDS = 3600;

  /**
   * Maximum file size (512 MB).
   */
  static readonly MAX_FILE_SIZE_BYTES = 512 * 1024 * 1024;

  constructor(private readonly configService: ConfigService) {}

  onModuleInit() {
    this.config = {
      bucket: this.configService.get<string>('S3_BUCKET') || 'temir-uploads',
      region: this.configService.get<string>('S3_REGION') || 'us-east-1',
      endpoint: this.configService.get<string>('S3_ENDPOINT'),
      forcePathStyle: this.configService.get<boolean>('S3_FORCE_PATH_STYLE') ?? false,
      accessKeyId: this.configService.get<string>('S3_ACCESS_KEY_ID'),
      secretAccessKey: this.configService.get<string>('S3_SECRET_ACCESS_KEY'),
    };

    const clientConfig: ConstructorParameters<typeof S3Client>[0] = {
      region: this.config.region,
      forcePathStyle: this.config.forcePathStyle,
    };

    // Use explicit credentials if provided
    if (this.config.accessKeyId && this.config.secretAccessKey) {
      clientConfig.credentials = {
        accessKeyId: this.config.accessKeyId,
        secretAccessKey: this.config.secretAccessKey,
      };
    }

    // Custom endpoint for S3-compatible services
    if (this.config.endpoint) {
      clientConfig.endpoint = this.config.endpoint;
    }

    this.client = new S3Client(clientConfig);

    this.logger.log(
      `Storage service initialized: bucket=${this.config.bucket}, region=${this.config.region}${this.config.endpoint ? `, endpoint=${this.config.endpoint}` : ''}`,
    );
  }

  /**
   * Get the default bucket name.
   */
  get bucket(): string {
    return this.config.bucket;
  }

  /**
   * Get the storage region.
   */
  get region(): string {
    return this.config.region;
  }

  /**
   * Generate a presigned PUT URL for direct client upload.
   *
   * @param key - S3 object key
   * @param contentType - MIME type
   * @param contentLength - File size in bytes
   * @param expirySeconds - URL expiry time
   */
  async createPresignedUploadUrl(
    key: string,
    contentType: string,
    contentLength: number,
    expirySeconds: number = StorageService.DEFAULT_UPLOAD_EXPIRY_SECONDS,
  ): Promise<PresignedUploadUrl> {
    const command = new PutObjectCommand({
      Bucket: this.config.bucket,
      Key: key,
      ContentType: contentType,
      ContentLength: contentLength,
    });

    const url = await getSignedUrl(this.client, command, {
      expiresIn: expirySeconds,
    });

    const expiresAt = new Date(Date.now() + expirySeconds * 1000);

    this.logger.debug(
      `Created presigned upload URL: key=${key}, expires=${expiresAt.toISOString()}`,
    );

    return {
      url,
      key,
      bucket: this.config.bucket,
      expiresAt,
    };
  }

  /**
   * Generate a presigned GET URL for file download.
   *
   * @param key - S3 object key
   * @param expirySeconds - URL expiry time
   * @param filename - Optional filename for Content-Disposition
   */
  async createPresignedDownloadUrl(
    key: string,
    expirySeconds: number = StorageService.DEFAULT_DOWNLOAD_EXPIRY_SECONDS,
    filename?: string,
  ): Promise<PresignedDownloadUrl> {
    const commandInput: GetObjectCommandInput = {
      Bucket: this.config.bucket,
      Key: key,
    };

    if (filename) {
      commandInput.ResponseContentDisposition = `attachment; filename="${encodeURIComponent(filename)}"`;
    }

    const command = new GetObjectCommand(commandInput);

    const url = await getSignedUrl(this.client, command, {
      expiresIn: expirySeconds,
    });

    const expiresAt = new Date(Date.now() + expirySeconds * 1000);

    this.logger.debug(
      `Created presigned download URL: key=${key}, expires=${expiresAt.toISOString()}`,
    );

    return {
      url,
      expiresAt,
    };
  }

  /**
   * Check if an object exists and get its metadata.
   */
  async headObject(key: string): Promise<StorageObjectMetadata | null> {
    try {
      const command = new HeadObjectCommand({
        Bucket: this.config.bucket,
        Key: key,
      });

      const response = await this.client.send(command);

      return {
        key,
        bucket: this.config.bucket,
        size: response.ContentLength ?? 0,
        contentType: response.ContentType ?? 'application/octet-stream',
        etag: response.ETag ?? '',
        lastModified: response.LastModified ?? new Date(),
      };
    } catch (error) {
      if ((error as { name?: string }).name === 'NotFound') {
        return null;
      }
      throw error;
    }
  }

  /**
   * Delete an object from storage.
   */
  async deleteObject(key: string): Promise<void> {
    const command = new DeleteObjectCommand({
      Bucket: this.config.bucket,
      Key: key,
    });

    await this.client.send(command);
    this.logger.debug(`Deleted object: key=${key}`);
  }

  /**
   * Compute SHA-256 hash of an object.
   *
   * Downloads the object and computes hash in streaming fashion.
   */
  async computeHash(key: string): Promise<string> {
    const command = new GetObjectCommand({
      Bucket: this.config.bucket,
      Key: key,
    });

    const response = await this.client.send(command);
    const body = response.Body as Readable;

    return new Promise((resolve, reject) => {
      const hash = createHash('sha256');

      body.on('data', (chunk: Buffer) => {
        hash.update(chunk);
      });

      body.on('end', () => {
        resolve(hash.digest('hex'));
      });

      body.on('error', reject);
    });
  }

  /**
   * Upload a buffer directly (for small files or server-side operations).
   */
  async uploadBuffer(
    key: string,
    buffer: Buffer,
    contentType: string,
  ): Promise<StorageObjectMetadata> {
    const command = new PutObjectCommand({
      Bucket: this.config.bucket,
      Key: key,
      Body: buffer,
      ContentType: contentType,
    });

    const response = await this.client.send(command);

    return {
      key,
      bucket: this.config.bucket,
      size: buffer.length,
      contentType,
      etag: response.ETag ?? '',
      lastModified: new Date(),
    };
  }

  /**
   * Generate a tenant-scoped storage key for uploads.
   *
   * Format: uploads/{tenantId}/{uploadId}/{filename}
   */
  static generateUploadKey(tenantId: string, uploadId: string, filename: string): string {
    // Sanitize filename to prevent path traversal
    const sanitized = filename.replace(/[^a-zA-Z0-9._-]/g, '_');
    return `uploads/${tenantId}/${uploadId}/${sanitized}`;
  }

  /**
   * Generate a storage key for run outputs.
   *
   * Format: outputs/{tenantId}/{runId}/{outputName}/{filename}
   */
  static generateOutputKey(
    tenantId: string,
    runId: string,
    outputName: string,
    filename: string,
  ): string {
    const sanitizedFilename = filename.replace(/[^a-zA-Z0-9._-]/g, '_');
    const sanitizedOutput = outputName.replace(/[^a-zA-Z0-9._-]/g, '_');
    return `outputs/${tenantId}/${runId}/${sanitizedOutput}/${sanitizedFilename}`;
  }
}
