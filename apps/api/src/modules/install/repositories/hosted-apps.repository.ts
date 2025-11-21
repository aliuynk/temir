import { Inject, Injectable, NotFoundException } from '@nestjs/common';
import type { Kysely, Selectable, Transaction } from 'kysely';

import { AppControlDatabase, CONTROL_DB_KYSELY } from '../../../database';

type DbOrTx = Kysely<AppControlDatabase> | Transaction<AppControlDatabase>;

type HostedAppRow = Selectable<AppControlDatabase['hosted_apps']>;

@Injectable()
export class HostedAppsRepository {
  constructor(@Inject(CONTROL_DB_KYSELY) private readonly db: Kysely<AppControlDatabase>) {}

  async findBySubdomain(subdomain: string, executor?: DbOrTx): Promise<HostedAppRow> {
    const q = (executor ?? this.db).withSchema('app_control');

    const row = await q
      .selectFrom('hosted_apps')
      .selectAll()
      .where('subdomain', '=', subdomain)
      .where('deleted_at', 'is', null)
      .limit(1)
      .executeTakeFirst();

    if (!row) {
      throw new NotFoundException(`Hosted app with subdomain ${subdomain} not found`);
    }
    return row;
  }
}
