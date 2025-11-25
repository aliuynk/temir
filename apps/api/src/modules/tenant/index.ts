/**
 * Tenant Module - Multi-tenancy infrastructure for Agent Commons.
 *
 * This module provides:
 * - User-tenant membership management
 * - Role-based access control within tenants
 * - Request-level tenant isolation via guards
 * - Decorators for clean controller integration
 *
 * @example Basic usage
 * ```ts
 * @Controller('runs')
 * @UseGuards(ClerkAuthGuard, TenantGuard)
 * export class RunsController {
 *   @Post()
 *   @TenantParam('tenantId')
 *   createRun(
 *     @TenantContext() ctx: TenantContextPayload,
 *     @Body() dto: CreateRunDto,
 *   ) {
 *     // ctx.tenantId, ctx.role, ctx.userId available
 *     // Guaranteed to be authorized for this tenant
 *   }
 * }
 * ```
 *
 * @example With action permissions
 * ```ts
 * @Post('members')
 * @TenantParam('tenantId')
 * @RequiresTenantAction('manage_members')
 * addMember(@TenantContext() ctx: TenantContextPayload) {
 *   // Only admins and owners can reach this
 * }
 * ```
 */

// Module
export { TenantModule } from './tenant.module';

// Guard
export { TenantGuard } from './tenant.guard';

// Service
export { TenantService } from './tenant.service';

// Repository
export { UserTenantsRepository } from './user-tenants.repository';

// Controllers
export { TenantController } from './tenant.controller';
export { TenantDevController } from './tenant-dev.controller';

// Decorators
export {
  TenantParam,
  TenantContext,
  TenantId,
  TenantRole,
  TenantOptional,
  RequiresTenantAction,
  UserId,
  TENANT_PARAM_KEY,
  TENANT_ACTION_KEY,
  TENANT_OPTIONAL_KEY,
  TENANT_CONTEXT_REQUEST_KEY,
} from './tenant.decorators';

// Types
export {
  TenantContextPayload,
  TenantSummary,
  UserTenantMembership,
  TenantAction,
  ROLE_HIERARCHY,
  ROLE_PERMISSIONS,
  hasMinimumRole,
  canPerformAction,
} from './tenant.types';

