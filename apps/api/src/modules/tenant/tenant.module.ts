import { Module } from '@nestjs/common';

import { AuthModule } from '../auth/auth.module';
import { TenantController } from './tenant.controller';
import { TenantDevController } from './tenant-dev.controller';
import { TenantGuard } from './tenant.guard';
import { TenantService } from './tenant.service';
import { UserTenantsRepository } from './user-tenants.repository';

/**
 * TenantModule provides multi-tenancy infrastructure.
 *
 * Components:
 * - UserTenantsRepository: Data access for user-tenant memberships
 * - TenantService: Business logic for tenant context and permissions
 * - TenantGuard: Request-level tenant isolation enforcement
 * - TenantController: APIs for member management
 *
 * Usage:
 * 1. Import TenantModule in your feature module
 * 2. Apply TenantGuard after ClerkAuthGuard on protected routes
 * 3. Use @TenantContext() decorator to access tenant info in handlers
 *
 * @example
 * ```ts
 * // In your feature module
 * @Module({
 *   imports: [TenantModule],
 *   controllers: [RunsController],
 * })
 * export class RunsModule {}
 *
 * // In your controller
 * @Controller('runs')
 * @UseGuards(ClerkAuthGuard, TenantGuard)
 * export class RunsController {
 *   @Get()
 *   @TenantParam('tenantId')
 *   getRuns(@TenantContext() ctx: TenantContextPayload) {
 *     // ctx.tenantId is guaranteed to be authorized
 *   }
 * }
 * ```
 */
@Module({
  imports: [AuthModule],
  controllers: [TenantController, TenantDevController],
  providers: [UserTenantsRepository, TenantService, TenantGuard],
  exports: [UserTenantsRepository, TenantService, TenantGuard],
})
export class TenantModule {}

