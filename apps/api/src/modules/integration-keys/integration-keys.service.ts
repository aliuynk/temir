import { createHmac, randomBytes } from 'node:crypto';

import { BadRequestException, Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { nanoid } from 'nanoid';

import { IntegrationKeysRepository, type IntegrationKeyRow } from './integration-keys.repository';

export interface MintIntegrationKeyInput {
  tenantId: string;
  name: string;
  allowedHelperIds: string[];
  dailyBudgetMinor?: number | null;
  currency?: string | null;
  actorId: string;
  createdByUserId: string;
  expiresAt?: Date | null;
}

export interface MintIntegrationKeyResult {
  integrationKeyId: string;
  token: string;
  tokenPrefix: string;
  createdAt: Date;
}

@Injectable()
export class IntegrationKeysService {
  private readonly logger = new Logger(IntegrationKeysService.name);
  private readonly pepper: string;

  constructor(
    private readonly repo: IntegrationKeysRepository,
    private readonly config: ConfigService,
  ) {
    const pepper = this.config.get<string>('INTEGRATION_KEY_PEPPER');
    const nodeEnv = this.config.get<string>('NODE_ENV') || process.env.NODE_ENV;
    const isProduction = nodeEnv === 'production';

    if (isProduction && (!pepper || pepper === 'dev-integration-key-pepper')) {
      const errorMessage =
        'FATAL: INTEGRATION_KEY_PEPPER must be configured in production and must not be "dev-integration-key-pepper".';
      this.logger.error(errorMessage);
      throw new Error(errorMessage);
    }

    if (!pepper) {
      this.logger.warn(
        'INTEGRATION_KEY_PEPPER is not configured. Falling back to "dev-integration-key-pepper" for local development. ' +
          'Override this in production.',
      );
    }

    this.pepper = pepper ?? 'dev-integration-key-pepper';
  }

  async mintKey(input: MintIntegrationKeyInput): Promise<MintIntegrationKeyResult> {
    if (!input.name.trim()) throw new BadRequestException('name_required');
    if (!Array.isArray(input.allowedHelperIds) || input.allowedHelperIds.length === 0) {
      throw new BadRequestException('allowed_helper_ids_required');
    }
    if (input.dailyBudgetMinor != null && input.dailyBudgetMinor < 0) {
      throw new BadRequestException('daily_budget_minor_invalid');
    }

    const integrationKeyId = `ik_${nanoid(12)}`;
    const token = this.generateToken();
    const tokenPrefix = token.slice(0, 16);
    const tokenHash = this.hashToken(token);

    const currency = (input.currency ?? 'USD').toUpperCase();
    const allowedHelperIds = Array.from(new Set(input.allowedHelperIds.map((id) => id.trim())))
      .filter(Boolean)
      .sort();

    const row = await this.repo.insert({
      integrationKeyId,
      tenantId: input.tenantId,
      name: input.name.trim(),
      tokenHash,
      tokenPrefix,
      actorId: input.actorId,
      allowedHelperIds,
      dailyBudgetMinor: input.dailyBudgetMinor ?? null,
      currency,
      createdByUserId: input.createdByUserId,
      expiresAt: input.expiresAt ?? null,
      metadata: { kind: 'mcp' },
    });

    return {
      integrationKeyId: row.integration_key_id,
      token,
      tokenPrefix: row.token_prefix,
      createdAt: row.created_at as unknown as Date,
    };
  }

  async getActiveKeyForToken(token: string): Promise<IntegrationKeyRow | null> {
    const tokenHash = this.hashToken(token);
    const row = await this.repo.findByTokenHash(tokenHash);
    if (!row) return null;

    if (row.status !== 'active') return null;
    if (row.revoked_at) return null;
    if (row.expires_at && new Date(row.expires_at).getTime() < Date.now()) return null;
    return row;
  }

  async listKeysForTenant(tenantId: string): Promise<IntegrationKeyRow[]> {
    return this.repo.listByTenantId(tenantId);
  }

  async revokeKey(tenantId: string, integrationKeyId: string): Promise<IntegrationKeyRow> {
    return this.repo.revoke(integrationKeyId, tenantId);
  }

  private generateToken(): string {
    const secret = randomBytes(32).toString('base64url');
    return `temir_ik_${secret}`;
  }

  private hashToken(token: string): string {
    return createHmac('sha256', this.pepper).update(token, 'utf8').digest('hex');
  }
}

