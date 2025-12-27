import { Inject, Injectable, Logger, NotFoundException } from '@nestjs/common';
import type { Kysely, Selectable, Transaction } from 'kysely';

import type { AppControlDatabase } from '../../../database';
import { CONTROL_DB_KYSELY } from '../../../database';
import type { RunSurface } from '../dto/create-run.dto';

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

export interface InstallWithHelper extends InstallRow {
  created_at: Date;
}

@Injectable()
export class InstallsRepository {
  private readonly logger = new Logger(InstallsRepository.name);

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

  /**
   * Find all installs for a tenant, optionally filtered by surface or helper.
   */
  async findByTenantId(
    tenantId: string,
    options?: { surface?: RunSurface; helperId?: string },
    executor?: DbOrTx,
  ): Promise<InstallWithHelper[]> {
    const q = (executor ?? this.db).withSchema('app_control');

    let query = q
      .selectFrom('installs')
      .select([
        'install_id',
        'tenant_id',
        'helper_id',
        'surface',
        'install_pricing',
        'trial_runs_used',
        'trial_credits_used_minor',
        'created_at',
      ])
      .where('tenant_id', '=', tenantId);

    if (options?.surface) {
      query = query.where('surface', '=', options.surface);
    }

    if (options?.helperId) {
      query = query.where('helper_id', '=', options.helperId);
    }

    const rows = await query.orderBy('created_at', 'desc').execute();

    return rows as InstallWithHelper[];
  }

  /**
   * Find an install by tenant, helper, and surface (unique combination).
   */
  async findByTenantHelperSurface(
    tenantId: string,
    helperId: string,
    surface: RunSurface,
    executor?: DbOrTx,
  ): Promise<InstallWithHelper | null> {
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
        'created_at',
      ])
      .where('tenant_id', '=', tenantId)
      .where('helper_id', '=', helperId)
      .where('surface', '=', surface)
      .limit(1)
      .executeTakeFirst();

    return row ? (row as InstallWithHelper) : null;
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

    this.logger.log(
      `Created install ${params.installId} for helper ${params.helperId} in tenant ${params.tenantId}`,
    );

    return row as InstallRow;
  }

  /**
   * Delete an install.
   */
  async delete(installId: string, executor?: DbOrTx): Promise<boolean> {
    const q = (executor ?? this.db).withSchema('app_control');

    const result = await q
      .deleteFrom('installs')
      .where('install_id', '=', installId)
      .executeTakeFirst();

    const deleted = Number(result.numDeletedRows) > 0;

    if (deleted) {
      this.logger.log(`Deleted install ${installId}`);
    }

    return deleted;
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

  /**
   * Update install pricing configuration.
   */
  async updatePricing(
    installId: string,
    pricing: Record<string, unknown>,
    executor?: DbOrTx,
  ): Promise<InstallRow> {
    const q = (executor ?? this.db).withSchema('app_control');

    const row = await q
      .updateTable('installs')
      .set({ install_pricing: pricing })
      .where('install_id', '=', installId)
      .returning([
        'install_id',
        'tenant_id',
        'helper_id',
        'surface',
        'install_pricing',
        'trial_runs_used',
        'trial_credits_used_minor',
      ])
      .executeTakeFirst();

    if (!row) {
      throw new NotFoundException(`Install ${installId} not found`);
    }

    this.logger.log(`Updated pricing for install ${installId}`);
    return row as InstallRow;
  }

  /**
   * Reset trial usage counters.
   */
  async resetTrialUsage(installId: string, executor?: DbOrTx): Promise<void> {
    const q = (executor ?? this.db).withSchema('app_control');
    await q
      .updateTable('installs')
      .set({
        trial_runs_used: 0,
        trial_credits_used_minor: 0,
      })
      .where('install_id', '=', installId)
      .executeTakeFirst();

    this.logger.log(`Reset trial usage for install ${installId}`);
  }

  /**
   * Get the database connection for transactions.
   */
  getDb(): Kysely<AppControlDatabase> {
    return this.db;
  }
}
