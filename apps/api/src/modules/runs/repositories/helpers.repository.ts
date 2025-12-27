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
  createdAt?: Date;
}

type DbOrTx = Kysely<AppControlDatabase> | Transaction<AppControlDatabase>;

type HelperVersionRow = Selectable<AppControlDatabase['helper_versions']>;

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
      .selectFrom('helper_versions')
      .select(['helper_id', 'version', 'manifest', 'created_at'])
      .where('helper_id', '=', helperId)
      .where('version', '=', version)
      .limit(1)
      .executeTakeFirst();

    if (!row) {
      throw new NotFoundException(`Helper version ${helperId}@${version} not found`);
    }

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
    return {
      helperId: row.helper_id,
      version: row.version,
      manifest: parsed.data,
      createdAt: row.created_at,
    };
  }

  async findLatest(helperId: string, executor?: DbOrTx): Promise<HelperVersionRecord> {
    const q = (executor ?? this.db).withSchema('app_control');

    const row = await q
      .selectFrom('helper_versions')
      .select(['helper_id', 'version', 'manifest', 'created_at'])
      .where('helper_id', '=', helperId)
      .orderBy('created_at', 'desc')
      .limit(1)
      .executeTakeFirst();

    if (!row) {
      throw new NotFoundException(`Helper ${helperId} has no versions`);
    }

    const parsed = HelperManifestSchema.safeParse(row.manifest);
    if (!parsed.success) {
      throw new InternalServerErrorException(
        `Helper manifest for ${row.helper_id}@${row.version} failed validation: ${parsed.error.message}`,
      );
    }

    return {
      helperId: row.helper_id,
      version: row.version,
      manifest: parsed.data,
      createdAt: row.created_at,
    };
  }

  async listLatest(executor?: DbOrTx): Promise<HelperVersionRecord[]> {
    const q = (executor ?? this.db).withSchema('app_control');

    const rows = await q
      .selectFrom('helper_versions')
      .select(['helper_id', 'version', 'manifest', 'created_at'])
      .orderBy('helper_id', 'asc')
      .orderBy('created_at', 'desc')
      .execute();

    const latestByHelper = new Map<string, HelperVersionRecord>();
    rows.forEach((row) => {
      if (latestByHelper.has(row.helper_id)) {
        return;
      }
      const parsed = HelperManifestSchema.safeParse(row.manifest);
      if (parsed.success) {
        latestByHelper.set(row.helper_id, {
          helperId: row.helper_id,
          version: row.version,
          manifest: parsed.data,
          createdAt: row.created_at,
        });
      }
    });

    return Array.from(latestByHelper.values());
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
}
