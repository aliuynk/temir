import { Inject, Injectable, NotFoundException } from '@nestjs/common';
import type { Kysely, Selectable, Transaction } from 'kysely';

import type { AppControlDatabase } from '../../../database';
import { CONTROL_DB_KYSELY } from '../../../database';

type DbOrTx = Kysely<AppControlDatabase> | Transaction<AppControlDatabase>;

export type HostedAppRow = Selectable<AppControlDatabase['hosted_apps']>;

export type CreateHostedAppParams = {
  hostedAppId: string;
  installId: string;
  tenantId: string;
  helperId: string;
  subdomain?: string | null;
  priceMinor: number;
  currency: string;
};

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

  async create(params: CreateHostedAppParams, executor?: DbOrTx): Promise<HostedAppRow> {
    const q = (executor ?? this.db).withSchema('app_control');

    const row = await q
      .insertInto('hosted_apps')
      .values({
        hosted_app_id: params.hostedAppId,
        install_id: params.installId,
        tenant_id: params.tenantId,
        helper_id: params.helperId,
        subdomain: params.subdomain,
        price_minor: params.priceMinor,
        currency: params.currency,
        published: false,
        theme: {},
      })
      .returningAll()
      .executeTakeFirstOrThrow();

    return row;
  }
}
