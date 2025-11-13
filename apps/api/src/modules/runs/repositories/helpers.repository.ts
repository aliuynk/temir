import { HelperManifest, HelperManifestSchema } from '@ac/schemas';
import { Injectable, InternalServerErrorException, NotFoundException } from '@nestjs/common';
import type { QueryResultRow } from 'pg';

import { ControlDbService, DbExecutor } from '../../../database';

interface HelperVersionRow extends QueryResultRow {
  helper_id: string;
  version: string;
  manifest: Record<string, any> | null;
}

export interface HelperVersionRecord {
  helperId: string;
  version: string;
  manifest: HelperManifest;
}

@Injectable()
export class HelpersRepository {
  constructor(private readonly db: ControlDbService) {}

  async findVersionOrThrow(
    helperId: string,
    version: string,
    executor?: DbExecutor,
  ): Promise<HelperVersionRecord> {
    const q = executor ?? this.db;
    const result = await q.query<HelperVersionRow>(
      `
        select helper_id, version, manifest
        from app_control.helper_versions
        where helper_id = $1 and version = $2
        limit 1
      `,
      [helperId, version],
    );
    if (result.rowCount === 0 || !result.rows[0]) {
      throw new NotFoundException(`Helper version ${helperId}@${version} not found`);
    }
    const [row] = result.rows;
    if (!row.manifest) {
      throw new InternalServerErrorException(`Helper manifest missing for ${row.helper_id}@${row.version}`);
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
