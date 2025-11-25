import {
  Controller,
  ForbiddenException,
  Get,
  Param,
  Post,
  UseGuards,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

import { ClerkAuthGuard } from '../auth/clerk-auth.guard';
import { UserId } from './tenant.decorators';
import { UserTenantsRepository } from './user-tenants.repository';
import type { UserTenantMembership } from './tenant.types';

/**
 * TenantDevController provides development-only utilities for tenant setup.
 *
 * These endpoints are ONLY available in development mode (NODE_ENV !== 'production').
 * They allow developers to quickly set up tenant access without manual database operations.
 *
 * @example Add yourself to the demo tenant:
 * ```bash
 * curl -X POST http://localhost:4000/v1/dev/tenants/join/demo-tenant \
 *   -H "Authorization: Bearer $CLERK_TOKEN"
 * ```
 */
@Controller('dev/tenants')
@UseGuards(ClerkAuthGuard)
export class TenantDevController {
  constructor(
    private readonly config: ConfigService,
    private readonly userTenantsRepo: UserTenantsRepository,
  ) {}

  /**
   * Guard to ensure this controller only works in development.
   */
  private assertDevelopmentMode(): void {
    const nodeEnv = this.config.get<string>('NODE_ENV');
    if (nodeEnv === 'production') {
      throw new ForbiddenException(
        'Development endpoints are not available in production',
      );
    }
  }

  /**
   * Join the authenticated user to a tenant as owner.
   * Development only.
   *
   * @example
   * POST /v1/dev/tenants/join/demo-tenant
   */
  @Post('join/:tenantId')
  async joinTenant(
    @Param('tenantId') tenantId: string,
    @UserId() userId: string,
  ): Promise<{ success: boolean; membership: UserTenantMembership }> {
    this.assertDevelopmentMode();

    const membership = await this.userTenantsRepo.upsert({
      userId,
      tenantId,
      role: 'owner',
    });

    return {
      success: true,
      membership,
    };
  }

  /**
   * Get all tenant memberships for the authenticated user.
   * Useful for debugging.
   *
   * @example
   * GET /v1/dev/tenants/me
   */
  @Get('me')
  async getMyMemberships(
    @UserId() userId: string,
  ): Promise<{ userId: string; memberships: UserTenantMembership[] }> {
    this.assertDevelopmentMode();

    const memberships = await this.userTenantsRepo.findByUserId(userId);

    return {
      userId,
      memberships,
    };
  }

  /**
   * Leave a tenant (remove membership).
   * Development only.
   *
   * @example
   * POST /v1/dev/tenants/leave/demo-tenant
   */
  @Post('leave/:tenantId')
  async leaveTenant(
    @Param('tenantId') tenantId: string,
    @UserId() userId: string,
  ): Promise<{ success: boolean; removed: boolean }> {
    this.assertDevelopmentMode();

    const removed = await this.userTenantsRepo.remove(userId, tenantId);

    return {
      success: true,
      removed,
    };
  }
}

