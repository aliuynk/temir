import { Inject, Injectable, NotFoundException } from '@nestjs/common';
import type { Kysely, Selectable, Transaction } from 'kysely';

import type { AppControlDatabase } from '../../database';
import { CONTROL_DB_KYSELY } from '../../database';

type DbOrTx = Kysely<AppControlDatabase> | Transaction<AppControlDatabase>;

export type IntegrationKeyRow = Selectable<AppControlDatabase['integration_keys']>;

@Injectable()
export class IntegrationKeysRepository {
  constructor(@Inject(CONTROL_DB_KYSELY) private readonly db: Kysely<AppControlDatabase>) {}

  async findById(id: string, executor?: DbOrTx): Promise<IntegrationKeyRow | null> {
    const q = (executor ?? this.db).withSchema('app_control');
    const row = await q
      .selectFrom('integration_keys')
      .selectAll()
      .where('integration_key_id', '=', id)
      .limit(1)
      .executeTakeFirst();
    return row ?? null;
  }

  async findByTokenHash(tokenHash: string, executor?: DbOrTx): Promise<IntegrationKeyRow | null> {
    const q = (executor ?? this.db).withSchema('app_control');
    const row = await q
      .selectFrom('integration_keys')
      .selectAll()
      .where('token_hash', '=', tokenHash)
      .limit(1)
      .executeTakeFirst();
    return row ?? null;
  }

  async listByTenantId(tenantId: string, executor?: DbOrTx): Promise<IntegrationKeyRow[]> {
    const q = (executor ?? this.db).withSchema('app_control');
    const rows = await q
      .selectFrom('integration_keys')
      .selectAll()
      .where('tenant_id', '=', tenantId)
      .orderBy('created_at', 'desc')
      .execute();
    return rows;
  }

  async insert(
    input: {
      integrationKeyId: string;
      tenantId: string;
      name: string;
      tokenHash: string;
      tokenPrefix: string;
      actorId: string;
      allowedHelperIds: string[];
      dailyBudgetMinor: number | null;
      currency: string;
      createdByUserId: string;
      expiresAt: Date | null;
      metadata?: Record<string, unknown>;
    },
    executor?: DbOrTx,
  ): Promise<IntegrationKeyRow> {
    const q = (executor ?? this.db).withSchema('app_control');
    const row = await q
      .insertInto('integration_keys')
      .values({
        integration_key_id: input.integrationKeyId,
        tenant_id: input.tenantId,
        name: input.name,
        token_hash: input.tokenHash,
        token_prefix: input.tokenPrefix,
        actor_id: input.actorId,
        allowed_helper_ids: input.allowedHelperIds,
        daily_budget_minor: input.dailyBudgetMinor,
        currency: input.currency,
        status: 'active',
        created_by_user_id: input.createdByUserId,
        expires_at: input.expiresAt,
        metadata: input.metadata ?? {},
      })
      .returningAll()
      .executeTakeFirst();

    if (!row) throw new Error('Failed to insert integration key');
    return row;
  }

  async revoke(
    integrationKeyId: string,
    tenantId: string,
    executor?: DbOrTx,
  ): Promise<IntegrationKeyRow> {
    const q = (executor ?? this.db).withSchema('app_control');
    const row = await q
      .updateTable('integration_keys')
      .set({
        status: 'revoked',
        revoked_at: new Date(),
      })
      .where('integration_key_id', '=', integrationKeyId)
      .where('tenant_id', '=', tenantId)
      .returningAll()
      .executeTakeFirst();

    if (!row) {
      throw new NotFoundException(`Integration key ${integrationKeyId} not found`);
    }
    return row;
  }
}

