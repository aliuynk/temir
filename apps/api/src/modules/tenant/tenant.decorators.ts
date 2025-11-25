import {
  createParamDecorator,
  ExecutionContext,
  SetMetadata,
} from '@nestjs/common';

import type { TenantAction } from './tenant.types';

/**
 * Key for storing the tenant param source in metadata.
 */
export const TENANT_PARAM_KEY = 'tenant:paramKey';

/**
 * Key for storing the required action in metadata.
 */
export const TENANT_ACTION_KEY = 'tenant:action';

/**
 * Key for storing whether tenant context is optional.
 */
export const TENANT_OPTIONAL_KEY = 'tenant:optional';

/**
 * Request property where tenant context is stored.
 */
export const TENANT_CONTEXT_REQUEST_KEY = 'tenantContext';

/**
 * Specify where to extract the tenant ID from in the request.
 *
 * @param key - Property name to look for (default: 'tenantId')
 *
 * Priority order:
 * 1. Route params (e.g., /tenants/:tenantId/runs)
 * 2. Query params (e.g., ?tenantId=xxx)
 * 3. Request body (e.g., { tenantId: 'xxx', ... })
 * 4. Header (e.g., X-AC-Tenant-ID)
 *
 * @example
 * ```ts
 * @Get(':tenantId/runs')
 * @TenantParam('tenantId')
 * getRuns() { ... }
 *
 * @Post('runs')
 * @TenantParam() // looks in body.tenantId
 * createRun(@Body() dto: CreateRunDto) { ... }
 * ```
 */
export const TenantParam = (key: string = 'tenantId') =>
  SetMetadata(TENANT_PARAM_KEY, key);

/**
 * Require a specific action permission in addition to tenant access.
 * Used with TenantGuard to enforce role-based permissions.
 *
 * @example
 * ```ts
 * @Post('members')
 * @RequiresTenantAction('manage_members')
 * addMember() { ... }
 * ```
 */
export const RequiresTenantAction = (action: TenantAction) =>
  SetMetadata(TENANT_ACTION_KEY, action);

/**
 * Mark tenant context as optional for this route.
 * The guard will still try to resolve tenant context,
 * but won't throw if it can't.
 *
 * @example
 * ```ts
 * @Get('me')
 * @TenantOptional()
 * getProfile() { ... } // Works with or without tenant context
 * ```
 */
export const TenantOptional = () => SetMetadata(TENANT_OPTIONAL_KEY, true);

/**
 * Extract the tenant context from the request.
 * Must be used with TenantGuard.
 *
 * @example
 * ```ts
 * @Get('runs')
 * @UseGuards(ClerkAuthGuard, TenantGuard)
 * getRuns(@TenantContext() ctx: TenantContextPayload) {
 *   console.log(ctx.tenantId, ctx.role);
 * }
 * ```
 */
export const TenantContext = createParamDecorator(
  (_data: unknown, ctx: ExecutionContext) => {
    const request = ctx.switchToHttp().getRequest();
    return request[TENANT_CONTEXT_REQUEST_KEY];
  },
);

/**
 * Extract just the tenant ID from the request.
 * Convenience decorator when you only need the ID.
 *
 * @example
 * ```ts
 * @Get('runs')
 * @UseGuards(ClerkAuthGuard, TenantGuard)
 * getRuns(@TenantId() tenantId: string) {
 *   console.log(tenantId);
 * }
 * ```
 */
export const TenantId = createParamDecorator(
  (_data: unknown, ctx: ExecutionContext) => {
    const request = ctx.switchToHttp().getRequest();
    return request[TENANT_CONTEXT_REQUEST_KEY]?.tenantId;
  },
);

/**
 * Extract the user's role in the current tenant.
 *
 * @example
 * ```ts
 * @Get('settings')
 * @UseGuards(ClerkAuthGuard, TenantGuard)
 * getSettings(@TenantRole() role: TenantRole) {
 *   if (role === 'owner') { ... }
 * }
 * ```
 */
export const TenantRole = createParamDecorator(
  (_data: unknown, ctx: ExecutionContext) => {
    const request = ctx.switchToHttp().getRequest();
    return request[TENANT_CONTEXT_REQUEST_KEY]?.role;
  },
);

/**
 * Extract the authenticated user's ID from the request.
 * Works with ClerkAuthGuard.
 *
 * @example
 * ```ts
 * @Get('me')
 * @UseGuards(ClerkAuthGuard)
 * getProfile(@UserId() userId: string) {
 *   console.log(userId);
 * }
 * ```
 */
export const UserId = createParamDecorator(
  (_data: unknown, ctx: ExecutionContext) => {
    const request = ctx.switchToHttp().getRequest();
    return request.user?.sub;
  },
);

