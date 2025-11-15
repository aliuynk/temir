import { HelperManifest, HelperManifestSchema } from '@ac/schemas';
import { Inject, Injectable, InternalServerErrorException, NotFoundException } from '@nestjs/common';
import type { Kysely, Selectable, Transaction } from 'kysely';

import { AppControlDatabase, CONTROL_DB_KYSELY } from '../../../database';

export interface HelperVersionRecord {
  helperId: string;
  version: string;
  manifest: HelperManifest;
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
      .select(['helper_id', 'version', 'manifest'])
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
    };
  }
}
