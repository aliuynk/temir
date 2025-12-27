import type { OnModuleDestroy } from '@nestjs/common';
import { Inject, Injectable, Logger } from '@nestjs/common';
import type { Pool, PoolClient, QueryResult, QueryResultRow } from 'pg';

import { LEDGER_DB_POOL } from './database.constants';
import type { DbExecutor, Sql } from './db.executor';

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

  async runInTransaction<T>(callback: (client: PoolClient) => Promise<T>): Promise<T> {
    const client = await this.pool.connect();
    try {
      // Ledger writes must be strongly consistent. Serializable prevents subtle
      // anomalies around balances/idempotency under concurrent postings.
      await client.query('BEGIN ISOLATION LEVEL SERIALIZABLE');
      const result = await callback(client);
      await client.query('COMMIT');
      return result;
    } catch (e) {
      await client.query('ROLLBACK');
      throw e;
    } finally {
      client.release();
    }
  }
}
