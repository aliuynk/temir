import { Inject, Injectable, NotFoundException } from '@nestjs/common';
import type { Kysely, Selectable, Transaction } from 'kysely';

import { AppControlDatabase, CONTROL_DB_KYSELY } from '../../../database';
import { RunSurface } from '../dto/create-run.dto';

type DbOrTx = Kysely<AppControlDatabase> | Transaction<AppControlDatabase>;

export type InstallRow = Selectable<AppControlDatabase['installs']> & {
  surface: RunSurface;
};

export type CreateInstallParams = {
  installId: string;
  tenantId: string;
  helperId: string;
  surface: RunSurface;
};

@Injectable()
export class InstallsRepository {
  constructor(@Inject(CONTROL_DB_KYSELY) private readonly db: Kysely<AppControlDatabase>) {}

  async findById(installId: string, executor?: DbOrTx): Promise<InstallRow> {
    const q = (executor ?? this.db).withSchema('app_control');

    const row = await q
      .selectFrom('installs')
      .select(['install_id', 'tenant_id', 'helper_id', 'surface'])
      .where('install_id', '=', installId)
      .limit(1)
      .executeTakeFirst();

    if (!row) {
      throw new NotFoundException(`Install ${installId} not registered`);
    }
    return row as InstallRow;
  }

  async create(params: CreateInstallParams, executor?: DbOrTx): Promise<InstallRow> {
    const q = (executor ?? this.db).withSchema('app_control');

    const row = await q
      .insertInto('installs')
      .values({
        install_id: params.installId,
        tenant_id: params.tenantId,
        helper_id: params.helperId,
        surface: params.surface,
      })
      .returning(['install_id', 'tenant_id', 'helper_id', 'surface'])
      .executeTakeFirstOrThrow();

    return row as InstallRow;
  }
}
