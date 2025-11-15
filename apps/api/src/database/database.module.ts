import { Global, Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Pool } from 'pg';

import { ControlDbService } from './control-db.service';
import { CONTROL_DB_KYSELY, CONTROL_DB_POOL, LEDGER_DB_POOL } from './database.constants';
import { LedgerDbService } from './ledger-db.service';
import type { AppControlDatabase } from './control-db.types';
import { Kysely, PostgresDialect } from 'kysely';

@Global()
@Module({
  providers: [
    {
      provide: CONTROL_DB_POOL,
      inject: [ConfigService],
      useFactory: async (config: ConfigService) => {
        const connectionString =
          config.get<string>('CONTROL_DB_URL') ??
          'postgres://postgres:postgres@localhost:5432/app_control';

        const pool = new Pool({
          connectionString,
          max: Number(config.get<number>('CONTROL_DB_POOL_MAX') ?? 10),
          idleTimeoutMillis: Number(config.get<number>('CONTROL_DB_IDLE_TIMEOUT_MS') ?? 10000),
          ssl:
            config.get<string>('CONTROL_DB_SSL') === 'true'
              ? { rejectUnauthorized: false }
              : undefined,
        });

        return pool;
      },
    },
    {
      provide: CONTROL_DB_KYSELY,
      inject: [CONTROL_DB_POOL],
      useFactory: (pool: Pool) =>
        new Kysely<AppControlDatabase>({
          dialect: new PostgresDialect({
            pool,
          }),
        }),
    },
    {
      provide: LEDGER_DB_POOL,
      inject: [ConfigService],
      useFactory: async (config: ConfigService) => {
        const connectionString =
          config.get<string>('LEDGER_DB_URL') ??
          'postgres://postgres:postgres@localhost:5432/app_ledger';

        const pool = new Pool({
          connectionString,
          max: Number(config.get<number>('LEDGER_DB_POOL_MAX') ?? 10),
          idleTimeoutMillis: Number(config.get<number>('LEDGER_DB_IDLE_TIMEOUT_MS') ?? 10000),
          ssl:
            config.get<string>('LEDGER_DB_SSL') === 'true'
              ? { rejectUnauthorized: false }
              : undefined,
        });

        return pool;
      },
    },
    ControlDbService,
    LedgerDbService,
  ],
  exports: [ControlDbService, LedgerDbService, CONTROL_DB_KYSELY],
})
export class DatabaseModule {}
