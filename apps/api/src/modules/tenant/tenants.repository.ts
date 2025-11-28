import { Inject, Injectable, Logger } from '@nestjs/common';
import type { Kysely, Transaction } from 'kysely';
import { nanoid } from 'nanoid';

import type { AppControlDatabase } from '../../database/control-db.types';
import { CONTROL_DB_KYSELY } from '../../database/database.constants';

type DbOrTx = Kysely<AppControlDatabase> | Transaction<AppControlDatabase>;

export interface CreateTenantParams {
  name: string;
  tenantId?: string;
}

export interface TenantRecord {
  tenantId: string;
  name: string;
  createdAt: Date;
}

@Injectable()
export class TenantsRepository {
  private readonly logger = new Logger(TenantsRepository.name);

  constructor(
    @Inject(CONTROL_DB_KYSELY)
    private readonly db: Kysely<AppControlDatabase>,
  ) {}

  /**
   * Create a new tenant.
   */
  async create(params: CreateTenantParams, executor?: DbOrTx): Promise<TenantRecord> {
    const q = (executor ?? this.db).withSchema('app_control');
    const tenantId = params.tenantId ?? `tenant_${nanoid(12)}`;

    const row = await q
      .insertInto('tenants')
      .values({
        tenant_id: tenantId,
        name: params.name,
      })
      .returning(['tenant_id', 'name', 'created_at'])
      .executeTakeFirstOrThrow();

    this.logger.log(`Created tenant ${tenantId}: ${params.name}`);

    return {
      tenantId: row.tenant_id,
      name: row.name,
      createdAt: row.created_at,
    };
  }

  /**
   * Find a tenant by ID.
   */
  async findById(tenantId: string, executor?: DbOrTx): Promise<TenantRecord | null> {
    const q = (executor ?? this.db).withSchema('app_control');

    const row = await q
      .selectFrom('tenants')
      .select(['tenant_id', 'name', 'created_at'])
      .where('tenant_id', '=', tenantId)
      .executeTakeFirst();

    if (!row) return null;

    return {
      tenantId: row.tenant_id,
      name: row.name,
      createdAt: row.created_at,
    };
  }

  /**
   * Check if a tenant exists.
   */
  async exists(tenantId: string, executor?: DbOrTx): Promise<boolean> {
    const q = (executor ?? this.db).withSchema('app_control');

    const result = await q
      .selectFrom('tenants')
      .select(q.fn.count('tenant_id').as('count'))
      .where('tenant_id', '=', tenantId)
      .executeTakeFirst();

    return Number(result?.count ?? 0) > 0;
  }

  /**
   * Update a tenant's name.
   */
  async updateName(
    tenantId: string,
    name: string,
    executor?: DbOrTx,
  ): Promise<TenantRecord | null> {
    const q = (executor ?? this.db).withSchema('app_control');

    const row = await q
      .updateTable('tenants')
      .set({ name })
      .where('tenant_id', '=', tenantId)
      .returning(['tenant_id', 'name', 'created_at'])
      .executeTakeFirst();

    if (!row) return null;

    this.logger.log(`Updated tenant ${tenantId} name to: ${name}`);

    return {
      tenantId: row.tenant_id,
      name: row.name,
      createdAt: row.created_at,
    };
  }

  /**
   * Delete a tenant.
   * WARNING: This cascades to all related data.
   */
  async delete(tenantId: string, executor?: DbOrTx): Promise<boolean> {
    const q = (executor ?? this.db).withSchema('app_control');

    const result = await q
      .deleteFrom('tenants')
      .where('tenant_id', '=', tenantId)
      .executeTakeFirst();

    const deleted = Number(result.numDeletedRows) > 0;

    if (deleted) {
      this.logger.warn(`Deleted tenant ${tenantId} and all related data`);
    }

    return deleted;
  }

  /**
   * Get member count for a tenant.
   */
  async getMemberCount(tenantId: string, executor?: DbOrTx): Promise<number> {
    const q = (executor ?? this.db).withSchema('app_control');

    const result = await q
      .selectFrom('user_tenants')
      .select(q.fn.count('user_id').as('count'))
      .where('tenant_id', '=', tenantId)
      .executeTakeFirst();

    return Number(result?.count ?? 0);
  }

  /**
   * Get the underlying database connection for transactions.
   */
  getDb(): Kysely<AppControlDatabase> {
    return this.db;
  }
}

