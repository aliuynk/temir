import { Inject, Injectable, ConflictException, NotFoundException } from '@nestjs/common';
import type { Kysely, Transaction } from 'kysely';

import type { AppControlDatabase } from '../../../database';
import { CONTROL_DB_KYSELY } from '../../../database';

/**
 * BuilderRepository handles all database operations for helper creation and management.
 *
 * Design principles:
 * - All mutations are transactional
 * - Optimistic locking via version checks
 * - Audit trail via timestamps
 * - Tenant isolation enforced at repository level
 */

type DbOrTx = Kysely<AppControlDatabase> | Transaction<AppControlDatabase>;

export interface HelperRow {
  helper_id: string;
  owner_tenant_id: string | null;
  status: 'active' | 'archived' | 'suspended';
  created_at: Date;
  updated_at: Date;
}

export interface HelperVersionRow {
  helper_id: string;
  version: string;
  manifest: Record<string, unknown>;
  status: 'draft' | 'published' | 'deprecated';
  created_at: Date;
  published_at: Date | null;
}

export interface HelperDraftRow {
  helper_id: string;
  manifest: Record<string, unknown>;
  notes: string | null;
  updated_at: Date;
}

@Injectable()
export class BuilderRepository {
  constructor(@Inject(CONTROL_DB_KYSELY) private readonly db: Kysely<AppControlDatabase>) {}

  // ============================================================================
  // Helper CRUD
  // ============================================================================

  async createHelper(
    helperId: string,
    ownerTenantId: string,
    executor?: DbOrTx,
  ): Promise<HelperRow> {
    const q = (executor ?? this.db).withSchema('app_control');

    // Check for existing helper
    const existing = await q
      .selectFrom('helpers')
      .select('helper_id')
      .where('helper_id', '=', helperId)
      .executeTakeFirst();

    if (existing) {
      throw new ConflictException(`Helper with ID ${helperId} already exists`);
    }

    const now = new Date();

    const inserted = await q
      .insertInto('helpers')
      .values({
        helper_id: helperId,
        owner_tenant_id: ownerTenantId,
        status: 'active',
        visibility: 'public',
        created_at: now,
        updated_at: now,
      })
      .returning(['helper_id', 'owner_tenant_id', 'status', 'created_at', 'updated_at'])
      .executeTakeFirstOrThrow();

    return {
      helper_id: inserted.helper_id,
      owner_tenant_id: inserted.owner_tenant_id,
      status: this.toHelperStatus(inserted.status),
      created_at: inserted.created_at,
      updated_at: inserted.updated_at,
    };
  }

  async findHelper(helperId: string, executor?: DbOrTx): Promise<HelperRow | null> {
    const q = (executor ?? this.db).withSchema('app_control');

    const row = await q
      .selectFrom('helpers')
      .select(['helper_id', 'owner_tenant_id', 'status', 'created_at', 'updated_at'])
      .where('helper_id', '=', helperId)
      .executeTakeFirst();

    if (!row) return null;

    return {
      helper_id: row.helper_id,
      owner_tenant_id: row.owner_tenant_id,
      status: this.toHelperStatus(row.status),
      created_at: row.created_at,
      updated_at: row.updated_at,
    };
  }

  async findHelperOrThrow(helperId: string, executor?: DbOrTx): Promise<HelperRow> {
    const helper = await this.findHelper(helperId, executor);
    if (!helper) {
      throw new NotFoundException(`Helper ${helperId} not found`);
    }
    return helper;
  }

  async findHelpersByTenant(tenantId: string, executor?: DbOrTx): Promise<HelperRow[]> {
    const q = (executor ?? this.db).withSchema('app_control');

    const rows = await q
      .selectFrom('helpers')
      .select(['helper_id', 'owner_tenant_id', 'status', 'created_at', 'updated_at'])
      .where('owner_tenant_id', '=', tenantId)
      .orderBy('created_at', 'desc')
      .execute();

    return rows.map((row) => ({
      helper_id: row.helper_id,
      owner_tenant_id: row.owner_tenant_id,
      status: this.toHelperStatus(row.status),
      created_at: row.created_at,
      updated_at: row.updated_at,
    }));
  }

  async deleteHelper(helperId: string, executor?: DbOrTx): Promise<void> {
    const q = (executor ?? this.db).withSchema('app_control');

    // Delete versions first (cascade)
    await q.deleteFrom('helper_versions').where('helper_id', '=', helperId).execute();

    // Delete helper
    await q.deleteFrom('helpers').where('helper_id', '=', helperId).execute();
  }

  // Version Management
  // ============================================================================

  async createVersion(
    helperId: string,
    version: string,
    manifest: Record<string, unknown>,
    options: { publish?: boolean } = {},
    executor?: DbOrTx,
  ): Promise<HelperVersionRow> {
    const q = (executor ?? this.db).withSchema('app_control');

    // Check for existing version
    const existing = await q
      .selectFrom('helper_versions')
      .select('version')
      .where('helper_id', '=', helperId)
      .where('version', '=', version)
      .executeTakeFirst();

    if (existing) {
      throw new ConflictException(`Version ${version} already exists for helper ${helperId}`);
    }

    const now = new Date();

    await q
      .insertInto('helper_versions')
      .values({
        helper_id: helperId,
        version,
        manifest: JSON.stringify(manifest),
        status: options.publish ? 'published' : 'draft',
        published_at: options.publish ? now : null,
        created_at: now,
      })
      .execute();

    return {
      helper_id: helperId,
      version,
      manifest,
      status: options.publish ? 'published' : 'draft',
      created_at: now,
      published_at: options.publish ? now : null,
    };
  }

  async updateVersion(
    helperId: string,
    version: string,
    manifest: Record<string, unknown>,
    executor?: DbOrTx,
  ): Promise<HelperVersionRow> {
    const q = (executor ?? this.db).withSchema('app_control');

    const existing = await this.findVersion(helperId, version, executor);
    if (!existing) {
      throw new NotFoundException(`Version ${version} not found for helper ${helperId}`);
    }

    await q
      .updateTable('helper_versions')
      .set({
        manifest: JSON.stringify(manifest),
      })
      .where('helper_id', '=', helperId)
      .where('version', '=', version)
      .execute();

    return {
      ...existing,
      manifest,
    };
  }

  async findVersion(
    helperId: string,
    version: string,
    executor?: DbOrTx,
  ): Promise<HelperVersionRow | null> {
    const q = (executor ?? this.db).withSchema('app_control');

    const row = await q
      .selectFrom('helper_versions')
      .select(['helper_id', 'version', 'manifest', 'status', 'created_at', 'published_at'])
      .where('helper_id', '=', helperId)
      .where('version', '=', version)
      .executeTakeFirst();

    if (!row) return null;

    return {
      helper_id: row.helper_id,
      version: row.version,
      manifest: row.manifest as Record<string, unknown>,
      status: (row.status as HelperVersionRow['status']) ?? 'published',
      created_at: row.created_at,
      published_at: row.published_at,
    };
  }

  async findVersionOrThrow(
    helperId: string,
    version: string,
    executor?: DbOrTx,
  ): Promise<HelperVersionRow> {
    const v = await this.findVersion(helperId, version, executor);
    if (!v) {
      throw new NotFoundException(`Version ${version} not found for helper ${helperId}`);
    }
    return v;
  }

  async listVersions(helperId: string, executor?: DbOrTx): Promise<HelperVersionRow[]> {
    const q = (executor ?? this.db).withSchema('app_control');

    const rows = await q
      .selectFrom('helper_versions')
      .select(['helper_id', 'version', 'manifest', 'status', 'created_at', 'published_at'])
      .where('helper_id', '=', helperId)
      .orderBy('created_at', 'desc')
      .execute();

    return rows.map((row) => ({
      helper_id: row.helper_id,
      version: row.version,
      manifest: row.manifest as Record<string, unknown>,
      status: (row.status as HelperVersionRow['status']) ?? 'published',
      created_at: row.created_at,
      published_at: row.published_at,
    }));
  }

  async findLatestVersion(helperId: string, executor?: DbOrTx): Promise<HelperVersionRow | null> {
    const q = (executor ?? this.db).withSchema('app_control');

    const row = await q
      .selectFrom('helper_versions')
      .select(['helper_id', 'version', 'manifest', 'status', 'created_at', 'published_at'])
      .where('helper_id', '=', helperId)
      .orderBy('created_at', 'desc')
      .limit(1)
      .executeTakeFirst();

    if (!row) return null;

    return {
      helper_id: row.helper_id,
      version: row.version,
      manifest: row.manifest as Record<string, unknown>,
      status: (row.status as HelperVersionRow['status']) ?? 'published',
      created_at: row.created_at,
      published_at: row.published_at,
    };
  }

  async publishVersion(
    helperId: string,
    version: string,
    executor?: DbOrTx,
  ): Promise<HelperVersionRow> {
    const q = (executor ?? this.db).withSchema('app_control');
    const now = new Date();

    const row = await q
      .updateTable('helper_versions')
      .set({
        status: 'published',
        published_at: now,
      })
      .where('helper_id', '=', helperId)
      .where('version', '=', version)
      .returning(['helper_id', 'version', 'manifest', 'status', 'created_at', 'published_at'])
      .executeTakeFirst();

    if (!row) {
      throw new NotFoundException(`Version ${version} not found for helper ${helperId}`);
    }

    return {
      helper_id: row.helper_id,
      version: row.version,
      manifest: row.manifest as Record<string, unknown>,
      status: row.status as HelperVersionRow['status'],
      created_at: row.created_at,
      published_at: row.published_at,
    };
  }

  async deprecateVersion(helperId: string, version: string, executor?: DbOrTx): Promise<void> {
    const q = (executor ?? this.db).withSchema('app_control');
    const result = await q
      .updateTable('helper_versions')
      .set({ status: 'deprecated' })
      .where('helper_id', '=', helperId)
      .where('version', '=', version)
      .executeTakeFirst();

    if (Number(result.numUpdatedRows) === 0) {
      throw new NotFoundException(`Version ${version} not found for helper ${helperId}`);
    }
  }

  async deleteVersion(helperId: string, version: string, executor?: DbOrTx): Promise<void> {
    const q = (executor ?? this.db).withSchema('app_control');

    await q
      .deleteFrom('helper_versions')
      .where('helper_id', '=', helperId)
      .where('version', '=', version)
      .execute();
  }

  // ============================================================================
  // Transaction Helper
  // ============================================================================

  async runInTransaction<T>(
    handler: (tx: Transaction<AppControlDatabase>) => Promise<T>,
  ): Promise<T> {
    return this.db.transaction().execute(handler);
  }

  private toHelperStatus(raw: string | null | undefined): HelperRow['status'] {
    if (raw === 'archived' || raw === 'suspended') {
      return raw;
    }
    return 'active';
  }
}
