import { forwardRef, Module } from '@nestjs/common';

import { AuthModule } from '../auth/auth.module';
import { InstallModule } from '../install/install.module';
import { InvitationsRepository } from './invitations.repository';
import { OnboardingController } from './onboarding.controller';
import { OnboardingService } from './onboarding.service';
import { TenantController } from './tenant.controller';
import { TenantDevController } from './tenant-dev.controller';
import { TenantGuard } from './tenant.guard';
import { TenantService } from './tenant.service';
import { TenantsRepository } from './tenants.repository';
import { UserTenantsRepository } from './user-tenants.repository';

/**
 * TenantModule provides multi-tenancy infrastructure.
 *
 * Components:
 * - TenantsRepository: Data access for tenants
 * - UserTenantsRepository: Data access for user-tenant memberships
 * - InvitationsRepository: Data access for tenant invitations
 * - TenantService: Business logic for tenant context and permissions
 * - OnboardingService: Tenant creation, invitation, and onboarding flows
 * - TenantGuard: Request-level tenant isolation enforcement
 * - TenantController: APIs for member management
 * - OnboardingController: APIs for tenant creation and invitations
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
  imports: [AuthModule, forwardRef(() => InstallModule)],
  controllers: [TenantController, TenantDevController, OnboardingController],
  providers: [
    TenantsRepository,
    UserTenantsRepository,
    InvitationsRepository,
    TenantService,
    OnboardingService,
    TenantGuard,
  ],
  exports: [
    TenantsRepository,
    UserTenantsRepository,
    InvitationsRepository,
    TenantService,
    OnboardingService,
    TenantGuard,
  ],
})
export class TenantModule {}

