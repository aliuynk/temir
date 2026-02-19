import {
  Inject,
  Injectable,
  InternalServerErrorException,
  NotFoundException,
} from '@nestjs/common';
import type { HelperManifest } from '@temir/schemas';
import { HelperManifestSchema } from '@temir/schemas';
import type { Kysely, Selectable, Transaction } from 'kysely';

import type { AppControlDatabase } from '../../../database';
import { CONTROL_DB_KYSELY } from '../../../database';

export interface HelperVersionRecord {
  helperId: string;
  version: string;
  manifest: HelperManifest;
  status: 'draft' | 'published' | 'deprecated';
  ownerTenantId: string | null;
  helperStatus: string | null;
  helperVisibility: string | null;
  createdAt?: Date;
  publishedAt?: Date | null;
}

type DbOrTx = Kysely<AppControlDatabase> | Transaction<AppControlDatabase>;

type HelperVersionRow = Selectable<AppControlDatabase['helper_versions']> &
  Pick<Selectable<AppControlDatabase['helpers']>, 'owner_tenant_id' | 'status' | 'visibility'>;

@Injectable()
export class HelpersRepository {
  constructor(@Inject(CONTROL_DB_KYSELY) private readonly db: Kysely<AppControlDatabase>) {}

  async findVersionOrThrow(
    helperId: string,
    version: string,
    executor?: DbOrTx,
  ): Promise<HelperVersionRecord> {
    const q = (executor ?? this.db).withSchema('app_control');

    const row = await q
      .selectFrom('helper_versions as hv')
      .innerJoin('helpers as h', 'h.helper_id', 'hv.helper_id')
      .select([
        'hv.helper_id',
        'hv.version',
        'hv.manifest',
        'hv.status',
        'hv.created_at',
        'hv.published_at',
        'h.owner_tenant_id',
        'h.status as helper_status',
        'h.visibility',
      ])
      .where('hv.helper_id', '=', helperId)
      .where('hv.version', '=', version)
      .limit(1)
      .executeTakeFirst();

    if (!row) {
      throw new NotFoundException(`Helper version ${helperId}@${version} not found`);
    }

    return this.toVersionRecord(row as unknown as HelperVersionRow);
  }

  async findPublishedVersionOrThrow(
    helperId: string,
    version: string,
    executor?: DbOrTx,
  ): Promise<HelperVersionRecord> {
    const q = (executor ?? this.db).withSchema('app_control');

    const row = await q
      .selectFrom('helper_versions as hv')
      .innerJoin('helpers as h', 'h.helper_id', 'hv.helper_id')
      .select([
        'hv.helper_id',
        'hv.version',
        'hv.manifest',
        'hv.status',
        'hv.created_at',
        'hv.published_at',
        'h.owner_tenant_id',
        'h.status as helper_status',
        'h.visibility',
      ])
      .where('hv.helper_id', '=', helperId)
      .where('hv.version', '=', version)
      .where('hv.status', '=', 'published')
      .where('h.status', '=', 'active')
      .where('h.visibility', '=', 'public')
      .limit(1)
      .executeTakeFirst();

    if (!row) {
      throw new NotFoundException(`Published helper version ${helperId}@${version} not found`);
    }

    return this.toVersionRecord(row as unknown as HelperVersionRow);
  }

  async findLatest(helperId: string, executor?: DbOrTx): Promise<HelperVersionRecord> {
    const q = (executor ?? this.db).withSchema('app_control');

    const row = await q
      .selectFrom('helper_versions as hv')
      .innerJoin('helpers as h', 'h.helper_id', 'hv.helper_id')
      .select([
        'hv.helper_id',
        'hv.version',
        'hv.manifest',
        'hv.status',
        'hv.created_at',
        'hv.published_at',
        'h.owner_tenant_id',
        'h.status as helper_status',
        'h.visibility',
      ])
      .where('hv.helper_id', '=', helperId)
      .orderBy('hv.created_at', 'desc')
      .limit(1)
      .executeTakeFirst();

    if (!row) {
      throw new NotFoundException(`Helper ${helperId} has no versions`);
    }

    return this.toVersionRecord(row as unknown as HelperVersionRow);
  }

  async findLatestPublished(helperId: string, executor?: DbOrTx): Promise<HelperVersionRecord> {
    const q = (executor ?? this.db).withSchema('app_control');

    const row = await q
      .selectFrom('helper_versions as hv')
      .innerJoin('helpers as h', 'h.helper_id', 'hv.helper_id')
      .select([
        'hv.helper_id',
        'hv.version',
        'hv.manifest',
        'hv.status',
        'hv.created_at',
        'hv.published_at',
        'h.owner_tenant_id',
        'h.status as helper_status',
        'h.visibility',
      ])
      .where('hv.helper_id', '=', helperId)
      .where('hv.status', '=', 'published')
      .where('h.status', '=', 'active')
      .where('h.visibility', '=', 'public')
      .orderBy('hv.published_at', 'desc')
      .orderBy('hv.created_at', 'desc')
      .limit(1)
      .executeTakeFirst();

    if (!row) {
      throw new NotFoundException(`Helper ${helperId} has no published versions`);
    }

    return this.toVersionRecord(row as unknown as HelperVersionRow);
  }

  async listLatest(executor?: DbOrTx): Promise<HelperVersionRecord[]> {
    const q = (executor ?? this.db).withSchema('app_control');

    const rows = await q
      .selectFrom('helper_versions as hv')
      .innerJoin('helpers as h', 'h.helper_id', 'hv.helper_id')
      .select([
        'hv.helper_id',
        'hv.version',
        'hv.manifest',
        'hv.status',
        'hv.created_at',
        'hv.published_at',
        'h.owner_tenant_id',
        'h.status as helper_status',
        'h.visibility',
      ])
      .orderBy('hv.helper_id', 'asc')
      .orderBy('hv.created_at', 'desc')
      .execute();

    const latestByHelper = new Map<string, HelperVersionRecord>();
    rows.forEach((row) => {
      if (latestByHelper.has(row.helper_id)) {
        return;
      }
      latestByHelper.set(row.helper_id, this.toVersionRecord(row as unknown as HelperVersionRow));
    });

    return Array.from(latestByHelper.values());
  }

  async listLatestPublished(executor?: DbOrTx): Promise<HelperVersionRecord[]> {
    const q = (executor ?? this.db).withSchema('app_control');

    const rows = await q
      .selectFrom('helper_versions as hv')
      .innerJoin('helpers as h', 'h.helper_id', 'hv.helper_id')
      .select([
        'hv.helper_id',
        'hv.version',
        'hv.manifest',
        'hv.status',
        'hv.created_at',
        'hv.published_at',
        'h.owner_tenant_id',
        'h.status as helper_status',
        'h.visibility',
      ])
      .where('hv.status', '=', 'published')
      .where('h.status', '=', 'active')
      .where('h.visibility', '=', 'public')
      .orderBy('hv.helper_id', 'asc')
      .orderBy('hv.published_at', 'desc')
      .orderBy('hv.created_at', 'desc')
      .execute();

    const latestByHelper = new Map<string, HelperVersionRecord>();
    rows.forEach((row) => {
      if (latestByHelper.has(row.helper_id)) {
        return;
      }
      latestByHelper.set(row.helper_id, this.toVersionRecord(row as unknown as HelperVersionRow));
    });

    return Array.from(latestByHelper.values());
  }

  async findLatestAccessible(
    helperId: string,
    tenantId: string,
    executor?: DbOrTx,
  ): Promise<HelperVersionRecord> {
    const ownerTenantId = await this.findOwnerTenantId(helperId, executor);
    if (ownerTenantId && ownerTenantId === tenantId) {
      return this.findLatest(helperId, executor);
    }
    return this.findLatestPublished(helperId, executor);
  }

  async findVersionAccessibleOrThrow(
    helperId: string,
    version: string,
    tenantId: string,
    executor?: DbOrTx,
  ): Promise<HelperVersionRecord> {
    const ownerTenantId = await this.findOwnerTenantId(helperId, executor);
    if (ownerTenantId && ownerTenantId === tenantId) {
      return this.findVersionOrThrow(helperId, version, executor);
    }
    return this.findPublishedVersionOrThrow(helperId, version, executor);
  }

  /**
   * Get all unique helpers (just the helper_id, not versions).
   * Used for auto-install on tenant creation.
   */
  async findAll(
    executor?: DbOrTx,
  ): Promise<{ helper_id: string; owner_tenant_id: string | null }[]> {
    const q = (executor ?? this.db).withSchema('app_control');

    const rows = await q.selectFrom('helpers').select(['helper_id', 'owner_tenant_id']).execute();

    return rows;
  }

  async findOwnerTenantId(helperId: string, executor?: DbOrTx): Promise<string | null> {
    const q = (executor ?? this.db).withSchema('app_control');
    const row = await q
      .selectFrom('helpers')
      .select(['owner_tenant_id'])
      .where('helper_id', '=', helperId)
      .limit(1)
      .executeTakeFirst();

    return row?.owner_tenant_id ?? null;
  }

  private toVersionRecord(row: HelperVersionRow): HelperVersionRecord {
    if (!row.manifest) {
      throw new InternalServerErrorException(
        `Helper manifest missing for ${row.helper_id}@${row.version}`,
      );
    }

    const parsed = HelperManifestSchema.safeParse(row.manifest);
    if (!parsed.success) {
      throw new InternalServerErrorException(
        `Helper manifest for ${row.helper_id}@${row.version} failed validation: ${parsed.error.message}`,
      );
    }

    const versionStatus = (row.status as string | undefined) ?? 'published';
    return {
      helperId: row.helper_id,
      version: row.version,
      manifest: parsed.data,
      status:
        versionStatus === 'draft' || versionStatus === 'deprecated' ? versionStatus : 'published',
      ownerTenantId: row.owner_tenant_id ?? null,
      helperStatus: (row as { helper_status?: string | null }).helper_status ?? null,
      helperVisibility: row.visibility ?? null,
      createdAt: row.created_at,
      publishedAt: (row as { published_at?: Date | null }).published_at ?? null,
    };
  }
}
