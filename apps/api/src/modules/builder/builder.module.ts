import { Module } from '@nestjs/common';

import { AuthModule } from '../auth/auth.module';
import { TenantModule } from '../tenant';

import { BuilderController } from './builder.controller';
import { BuilderService } from './builder.service';
import { BuilderRepository } from './repositories/builder.repository';

/**
 * BuilderModule provides helper creation and management capabilities.
 *
 * This module enables builders to:
 * - Create new helpers with manifests
 * - Manage versions (draft, publish, deprecate)
 * - Validate manifests before publishing
 *
 * Dependencies:
 * - AuthModule: JWT authentication
 * - TenantModule: Tenant context and access control
 * - DatabaseModule: Global database access (no import needed)
 */
@Module({
  imports: [AuthModule, TenantModule],
  controllers: [BuilderController],
  providers: [BuilderService, BuilderRepository],
  exports: [BuilderService],
})
export class BuilderModule {}


