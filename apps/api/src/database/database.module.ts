import { Global, Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Pool } from 'pg';

import { CONTROL_DB_POOL } from './database.constants';
import { ControlDbService } from './control-db.service';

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
          ssl: config.get<string>('CONTROL_DB_SSL') === 'true' ? { rejectUnauthorized: false } : undefined,
        });

        return pool;
      },
    },
    ControlDbService,
  ],
  exports: [ControlDbService],
})
export class DatabaseModule {}


