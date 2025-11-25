import { Inject, Injectable, Logger } from '@nestjs/common';
import type { Kysely, Transaction } from 'kysely';

import type { AppControlDatabase, TenantRole } from '../../database/control-db.types';
import { CONTROL_DB_KYSELY } from '../../database/database.constants';
import type { TenantSummary, UserTenantMembership } from './tenant.types';

type DbOrTx = Kysely<AppControlDatabase> | Transaction<AppControlDatabase>;

export interface CreateMembershipParams {
  userId: string;
  tenantId: string;
  role: TenantRole;
}

export interface UpdateMembershipParams {
  userId: string;
  tenantId: string;
  role: TenantRole;
}

@Injectable()
export class UserTenantsRepository {
  private readonly logger = new Logger(UserTenantsRepository.name);

  constructor(
    @Inject(CONTROL_DB_KYSELY)
    private readonly db: Kysely<AppControlDatabase>,
  ) {}

  /**
   * Get all tenant memberships for a user.
   * This is the primary query for building tenant context.
   */
  async findByUserId(userId: string, executor?: DbOrTx): Promise<UserTenantMembership[]> {
    const q = (executor ?? this.db).withSchema('app_control');

    const rows = await q
      .selectFrom('user_tenants')
      .select(['user_id', 'tenant_id', 'role', 'created_at', 'updated_at'])
      .where('user_id', '=', userId)
      .execute();

    return rows.map((row) => ({
      userId: row.user_id,
      tenantId: row.tenant_id,
      role: row.role,
      createdAt: row.created_at,
      updatedAt: row.updated_at,
    }));
  }

  /**
   * Get a user's membership in a specific tenant.
   * Returns null if the user is not a member.
   */
  async findMembership(
    userId: string,
    tenantId: string,
    executor?: DbOrTx,
  ): Promise<UserTenantMembership | null> {
    const q = (executor ?? this.db).withSchema('app_control');

    const row = await q
      .selectFrom('user_tenants')
      .select(['user_id', 'tenant_id', 'role', 'created_at', 'updated_at'])
      .where('user_id', '=', userId)
      .where('tenant_id', '=', tenantId)
      .executeTakeFirst();

    if (!row) return null;

    return {
      userId: row.user_id,
      tenantId: row.tenant_id,
      role: row.role,
      createdAt: row.created_at,
      updatedAt: row.updated_at,
    };
  }

  /**
   * Check if a user has access to a tenant.
   * Optimized for guard checks - does not return full membership.
   */
  async userHasAccess(userId: string, tenantId: string, executor?: DbOrTx): Promise<boolean> {
    const q = (executor ?? this.db).withSchema('app_control');

    const result = await q
      .selectFrom('user_tenants')
      .select(q.fn.count('user_id').as('count'))
      .where('user_id', '=', userId)
      .where('tenant_id', '=', tenantId)
      .executeTakeFirst();

    return Number(result?.count ?? 0) > 0;
  }

  /**
   * Get all tenants a user has access to with basic info.
   * Used for tenant switcher UI.
   */
  async findTenantsForUser(userId: string, executor?: DbOrTx): Promise<TenantSummary[]> {
    const q = (executor ?? this.db).withSchema('app_control');

    const rows = await q
      .selectFrom('user_tenants')
      .innerJoin('tenants', 'tenants.tenant_id', 'user_tenants.tenant_id')
      .select(['user_tenants.tenant_id', 'tenants.name', 'user_tenants.role'])
      .where('user_tenants.user_id', '=', userId)
      .execute();

    return rows.map((row) => ({
      tenantId: row.tenant_id,
      name: row.name,
      role: row.role,
    }));
  }

  /**
   * Get all members of a tenant.
   * Used for member management UI.
   */
  async findByTenantId(tenantId: string, executor?: DbOrTx): Promise<UserTenantMembership[]> {
    const q = (executor ?? this.db).withSchema('app_control');

    const rows = await q
      .selectFrom('user_tenants')
      .select(['user_id', 'tenant_id', 'role', 'created_at', 'updated_at'])
      .where('tenant_id', '=', tenantId)
      .execute();

    return rows.map((row) => ({
      userId: row.user_id,
      tenantId: row.tenant_id,
      role: row.role,
      createdAt: row.created_at,
      updatedAt: row.updated_at,
    }));
  }

  /**
   * Add a user to a tenant with a specific role.
   */
  async create(
    params: CreateMembershipParams,
    executor?: DbOrTx,
  ): Promise<UserTenantMembership> {
    const q = (executor ?? this.db).withSchema('app_control');
    const now = new Date();

    const row = await q
      .insertInto('user_tenants')
      .values({
        user_id: params.userId,
        tenant_id: params.tenantId,
        role: params.role,
        created_at: now,
        updated_at: now,
      })
      .returning(['user_id', 'tenant_id', 'role', 'created_at', 'updated_at'])
      .executeTakeFirstOrThrow();

    this.logger.log(
      `User ${params.userId} added to tenant ${params.tenantId} with role ${params.role}`,
    );

    return {
      userId: row.user_id,
      tenantId: row.tenant_id,
      role: row.role,
      createdAt: row.created_at,
      updatedAt: row.updated_at,
    };
  }

  /**
   * Update a user's role in a tenant.
   */
  async updateRole(
    params: UpdateMembershipParams,
    executor?: DbOrTx,
  ): Promise<UserTenantMembership | null> {
    const q = (executor ?? this.db).withSchema('app_control');

    const row = await q
      .updateTable('user_tenants')
      .set({
        role: params.role,
        updated_at: new Date(),
      })
      .where('user_id', '=', params.userId)
      .where('tenant_id', '=', params.tenantId)
      .returning(['user_id', 'tenant_id', 'role', 'created_at', 'updated_at'])
      .executeTakeFirst();

    if (!row) return null;

    this.logger.log(
      `User ${params.userId} role updated to ${params.role} in tenant ${params.tenantId}`,
    );

    return {
      userId: row.user_id,
      tenantId: row.tenant_id,
      role: row.role,
      createdAt: row.created_at,
      updatedAt: row.updated_at,
    };
  }

  /**
   * Remove a user from a tenant.
   */
  async remove(userId: string, tenantId: string, executor?: DbOrTx): Promise<boolean> {
    const q = (executor ?? this.db).withSchema('app_control');

    const result = await q
      .deleteFrom('user_tenants')
      .where('user_id', '=', userId)
      .where('tenant_id', '=', tenantId)
      .executeTakeFirst();

    const deleted = Number(result.numDeletedRows) > 0;

    if (deleted) {
      this.logger.log(`User ${userId} removed from tenant ${tenantId}`);
    }

    return deleted;
  }

  /**
   * Upsert membership - create if not exists, update if exists.
   * Useful for sync operations.
   */
  async upsert(params: CreateMembershipParams, executor?: DbOrTx): Promise<UserTenantMembership> {
    const q = (executor ?? this.db).withSchema('app_control');
    const now = new Date();

    const row = await q
      .insertInto('user_tenants')
      .values({
        user_id: params.userId,
        tenant_id: params.tenantId,
        role: params.role,
        created_at: now,
        updated_at: now,
      })
      .onConflict((oc) =>
        oc.columns(['user_id', 'tenant_id']).doUpdateSet({
          role: params.role,
          updated_at: now,
        }),
      )
      .returning(['user_id', 'tenant_id', 'role', 'created_at', 'updated_at'])
      .executeTakeFirstOrThrow();

    return {
      userId: row.user_id,
      tenantId: row.tenant_id,
      role: row.role,
      createdAt: row.created_at,
      updatedAt: row.updated_at,
    };
  }
}

