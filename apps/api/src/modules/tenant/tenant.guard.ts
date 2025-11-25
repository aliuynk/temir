import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
  Logger,
  UnauthorizedException,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';

import {
  TENANT_ACTION_KEY,
  TENANT_CONTEXT_REQUEST_KEY,
  TENANT_OPTIONAL_KEY,
  TENANT_PARAM_KEY,
} from './tenant.decorators';
import { TenantService } from './tenant.service';
import { canPerformAction, type TenantAction } from './tenant.types';

/**
 * Header name for tenant ID when not in route/body.
 */
const TENANT_HEADER = 'x-ac-tenant-id';

/**
 * TenantGuard enforces tenant isolation on protected routes.
 *
 * Prerequisites:
 * - ClerkAuthGuard must run first (to populate request.user)
 * - Use @TenantParam() to specify where tenant ID comes from
 * - Use @RequiresTenantAction() to require specific permissions
 *
 * The guard:
 * 1. Extracts the tenant ID from route/query/body/header
 * 2. Verifies the user has access to the tenant
 * 3. Optionally checks for specific action permissions
 * 4. Attaches TenantContextPayload to request for use in handlers
 *
 * @example
 * ```ts
 * @Controller('tenants/:tenantId')
 * @UseGuards(ClerkAuthGuard, TenantGuard)
 * export class TenantRunsController {
 *   @Get('runs')
 *   @TenantParam('tenantId')
 *   getRuns(@TenantContext() ctx: TenantContextPayload) {
 *     // ctx.tenantId, ctx.role, ctx.memberships available
 *   }
 *
 *   @Post('installs')
 *   @TenantParam('tenantId')
 *   @RequiresTenantAction('manage_installs')
 *   createInstall() { ... }
 * }
 * ```
 */
@Injectable()
export class TenantGuard implements CanActivate {
  private readonly logger = new Logger(TenantGuard.name);

  constructor(
    private readonly reflector: Reflector,
    private readonly tenantService: TenantService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest();

    // Step 1: Ensure user is authenticated (ClerkAuthGuard should have run)
    const user = request.user;
    if (!user?.sub) {
      throw new UnauthorizedException(
        'Authentication required. TenantGuard must be used with ClerkAuthGuard.',
      );
    }
    const userId = user.sub as string;

    // Step 2: Check if tenant context is optional for this route
    const isOptional = this.reflector.getAllAndOverride<boolean>(
      TENANT_OPTIONAL_KEY,
      [context.getHandler(), context.getClass()],
    );

    // Step 3: Extract tenant ID from request
    const paramKey = this.reflector.getAllAndOverride<string>(
      TENANT_PARAM_KEY,
      [context.getHandler(), context.getClass()],
    ) ?? 'tenantId';

    const tenantId = this.extractTenantId(request, paramKey);

    if (!tenantId) {
      if (isOptional) {
        this.logger.debug(
          `No tenant ID found for optional tenant route: ${request.method} ${request.url}`,
        );
        return true;
      }
      throw new ForbiddenException(
        `Tenant context required. Provide tenant ID via route param, query, body, or ${TENANT_HEADER} header.`,
      );
    }

    // Step 4: Build and validate tenant context
    try {
      const tenantContext = await this.tenantService.buildTenantContext(
        userId,
        tenantId,
      );

      // Step 5: Check for required action permissions
      const requiredAction = this.reflector.getAllAndOverride<TenantAction>(
        TENANT_ACTION_KEY,
        [context.getHandler(), context.getClass()],
      );

      if (requiredAction && !canPerformAction(tenantContext.role, requiredAction)) {
        this.logger.warn(
          `User ${userId} lacks permission ${requiredAction} in tenant ${tenantId}`,
        );
        throw new ForbiddenException(
          `You do not have permission to ${requiredAction.replace(/_/g, ' ')} in this tenant`,
        );
      }

      // Step 6: Attach tenant context to request
      request[TENANT_CONTEXT_REQUEST_KEY] = tenantContext;

      this.logger.debug(
        `Tenant context established: user=${userId} tenant=${tenantId} role=${tenantContext.role}`,
      );

      return true;
    } catch (error) {
      if (isOptional && error instanceof ForbiddenException) {
        this.logger.debug(
          `Optional tenant context failed for ${userId}: ${(error as Error).message}`,
        );
        return true;
      }
      throw error;
    }
  }

  /**
   * Extract tenant ID from various request sources.
   *
   * Priority:
   * 1. Route params (most explicit)
   * 2. Query params
   * 3. Request body
   * 4. Header (for cross-cutting concerns)
   */
  private extractTenantId(request: any, paramKey: string): string | null {
    // Route params (e.g., /tenants/:tenantId)
    if (request.params?.[paramKey]) {
      return request.params[paramKey];
    }

    // Query params (e.g., ?tenantId=xxx)
    if (request.query?.[paramKey]) {
      return request.query[paramKey];
    }

    // Request body (e.g., { tenantId: 'xxx' })
    if (request.body?.[paramKey]) {
      return request.body[paramKey];
    }

    // Also check snake_case version for body
    const snakeKey = this.toSnakeCase(paramKey);
    if (request.body?.[snakeKey]) {
      return request.body[snakeKey];
    }

    // Header fallback (X-AC-Tenant-ID)
    const headerValue = request.headers?.[TENANT_HEADER];
    if (headerValue) {
      return headerValue;
    }

    return null;
  }

  private toSnakeCase(str: string): string {
    return str.replace(/([A-Z])/g, '_$1').toLowerCase();
  }
}

