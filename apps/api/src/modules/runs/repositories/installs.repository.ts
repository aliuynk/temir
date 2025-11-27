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
      .select([
        'install_id',
        'tenant_id',
        'helper_id',
        'surface',
        'install_pricing',
        'trial_runs_used',
        'trial_credits_used_minor',
      ])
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

  async incrementTrialUsage(
    installId: string,
    delta: { runs?: number; creditsMinor?: number },
    executor?: DbOrTx,
  ): Promise<void> {
    const q = (executor ?? this.db).withSchema('app_control');
    await q
      .updateTable('installs')
      .set((eb) => ({
        trial_runs_used: eb('trial_runs_used', '+', delta.runs ?? 0),
        trial_credits_used_minor: eb('trial_credits_used_minor', '+', delta.creditsMinor ?? 0),
      }))
      .where('install_id', '=', installId)
      .executeTakeFirst();
  }
}
