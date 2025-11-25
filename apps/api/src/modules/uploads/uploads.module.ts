import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';

import { DatabaseModule } from '../../database';
import { AuthModule } from '../auth/auth.module';
import { TenantModule } from '../tenant';

import { UploadsRepository } from './repositories/uploads.repository';
import { StorageService } from './storage.service';
import { UploadsService } from './uploads.service';
import { UploadsController } from './uploads.controller';
import { UploadsInternalController } from './uploads-internal.controller';

/**
 * Module for file uploads with presigned URLs.
 *
 * Features:
 * - Presigned S3 upload URLs
 * - SHA-256 hash computation for integrity
 * - Tenant-scoped storage
 * - File reference resolution for runs
 */
@Module({
  imports: [
    ConfigModule,
    DatabaseModule,
    AuthModule,
    TenantModule,
  ],
  controllers: [
    UploadsController,
    UploadsInternalController,
  ],
  providers: [
    StorageService,
    UploadsService,
    UploadsRepository,
  ],
  exports: [
    StorageService,
    UploadsService,
  ],
})
export class UploadsModule {}

