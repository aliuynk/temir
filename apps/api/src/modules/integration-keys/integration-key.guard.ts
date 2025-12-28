import type { CanActivate, ExecutionContext } from '@nestjs/common';
import { Injectable, UnauthorizedException } from '@nestjs/common';
import type { Request } from 'express';

import { IntegrationKeysService } from './integration-keys.service';

export interface IntegrationKeyAuthContext {
  integrationKeyId: string;
  tenantId: string;
  actorId: string;
  allowedHelperIds: string[];
  dailyBudgetMinor: number | null;
  currency: string;
}

export type IntegrationKeyRequest = Request & { integrationKey?: IntegrationKeyAuthContext };

@Injectable()
export class IntegrationKeyGuard implements CanActivate {
  constructor(private readonly keys: IntegrationKeysService) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest<IntegrationKeyRequest>();
    const header = request.header('authorization');

    if (!header || typeof header !== 'string' || !header.startsWith('Bearer ')) {
      throw new UnauthorizedException('Missing integration key');
    }

    const token = header.slice('Bearer '.length).trim();
    if (!token) throw new UnauthorizedException('Missing integration key');

    const row = await this.keys.getActiveKeyForToken(token);
    if (!row) throw new UnauthorizedException('Invalid integration key');

    request.integrationKey = {
      integrationKeyId: row.integration_key_id,
      tenantId: row.tenant_id,
      actorId: row.actor_id,
      allowedHelperIds: row.allowed_helper_ids ?? [],
      dailyBudgetMinor: row.daily_budget_minor ?? null,
      currency: row.currency ?? 'USD',
    };

    return true;
  }
}

