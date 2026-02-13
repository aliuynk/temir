import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Post,
  UseGuards,
} from '@nestjs/common';

import { ClerkAuthGuard } from '../auth/clerk-auth.guard';
import { RequiresTenantAction, TenantContext, TenantParam } from '../tenant';
import { TenantGuard } from '../tenant/tenant.guard';
import type { TenantContextPayload } from '../tenant/tenant.types';
import {
  CreateIntegrationKeyDto,
  type CreateIntegrationKeyResponseDto,
} from './dto/create-integration-key.dto';
import type {
  IntegrationKeyListItemDto,
  ListIntegrationKeysResponseDto,
} from './dto/list-integration-keys.dto';
import { IntegrationKeysService } from './integration-keys.service';

@Controller('integration-keys')
@UseGuards(ClerkAuthGuard, TenantGuard)
export class IntegrationKeysController {
  constructor(private readonly keys: IntegrationKeysService) {}

  @Get()
  @TenantParam('tenantId')
  @RequiresTenantAction('manage_integrations')
  async list(@TenantContext() ctx: TenantContextPayload): Promise<ListIntegrationKeysResponseDto> {
    const rows = await this.keys.listKeysForTenant(ctx.tenantId);
    const integrationKeys: IntegrationKeyListItemDto[] = rows.map((row) => ({
      integrationKeyId: row.integration_key_id,
      name: row.name,
      tokenPrefix: row.token_prefix,
      actorId: row.actor_id,
      status: row.status,
      allowedHelperIds: row.allowed_helper_ids ?? [],
      dailyBudgetMinor: row.daily_budget_minor ?? null,
      currency: row.currency,
      createdByUserId: row.created_by_user_id,
      createdAt: new Date(row.created_at as unknown as Date).toISOString(),
      updatedAt: new Date(row.updated_at as unknown as Date).toISOString(),
      lastUsedAt: row.last_used_at ? new Date(row.last_used_at).toISOString() : null,
      revokedAt: row.revoked_at ? new Date(row.revoked_at).toISOString() : null,
      expiresAt: row.expires_at ? new Date(row.expires_at).toISOString() : null,
    }));

    return { integrationKeys };
  }

  @Post()
  @TenantParam('tenantId')
  @RequiresTenantAction('manage_integrations')
  async create(
    @TenantContext() ctx: TenantContextPayload,
    @Body() dto: CreateIntegrationKeyDto,
  ): Promise<CreateIntegrationKeyResponseDto> {
    let expiresAt: Date | null = null;
    if (dto.expiresAt) {
      const parsed = new Date(dto.expiresAt);
      if (Number.isNaN(parsed.getTime())) {
        throw new BadRequestException('expires_at_invalid');
      }
      expiresAt = parsed;
    }

    const actorId = dto.actorId ?? `clerk:${ctx.userId}`;
    const minted = await this.keys.mintKey({
      tenantId: ctx.tenantId,
      name: dto.name,
      allowedHelperIds: dto.allowedHelperIds,
      dailyBudgetMinor: dto.dailyBudgetMinor ?? null,
      currency: dto.currency ?? null,
      actorId,
      createdByUserId: ctx.userId,
      expiresAt,
    });

    return {
      integrationKeyId: minted.integrationKeyId,
      token: minted.token,
      tokenPrefix: minted.tokenPrefix,
      createdAt: minted.createdAt.toISOString(),
    };
  }

  @Delete(':integrationKeyId')
  @TenantParam('tenantId')
  @RequiresTenantAction('manage_integrations')
  async revoke(
    @TenantContext() ctx: TenantContextPayload,
    @Param('integrationKeyId') integrationKeyId: string,
  ): Promise<{ success: boolean }> {
    await this.keys.revokeKey(ctx.tenantId, integrationKeyId);
    return { success: true };
  }
}
