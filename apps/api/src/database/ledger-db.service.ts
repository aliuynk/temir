import { Inject, Injectable, Logger, OnModuleDestroy } from '@nestjs/common';
import { Pool, QueryResult, QueryResultRow } from 'pg';

import { LEDGER_DB_POOL } from './database.constants';
import type { DbExecutor, Sql } from './db.executor';
import { wrapPoolClient } from './db.executor';

@Injectable()
export class LedgerDbService implements OnModuleDestroy, DbExecutor {
  private readonly logger = new Logger(LedgerDbService.name);

  constructor(@Inject(LEDGER_DB_POOL) private readonly pool: Pool) {}

  async onModuleDestroy(): Promise<void> {
    await this.pool.end();
  }

  async query<R extends QueryResultRow = any>(
    queryText: Sql,
    params?: any[],
  ): Promise<QueryResult<R>> {
    try {
      return await this.pool.query<R>(queryText as any, params);
    } catch (error) {
      this.logger.error('Ledger query failed', { queryText, params, error });
      throw error;
    }
  }

  async runInTransaction<T>(handler: (executor: DbExecutor) => Promise<T>): Promise<T> {
    const client = await this.pool.connect();
    try {
      await client.query('BEGIN');
      const result = await handler(wrapPoolClient(client));
      await client.query('COMMIT');
      return result;
    } catch (error) {
      await client.query('ROLLBACK');
      this.logger.error('Ledger transaction rolled back', { error });
      throw error;
    } finally {
      client.release();
    }
  }
}
