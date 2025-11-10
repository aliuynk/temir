import { Inject, Injectable, Logger, OnModuleDestroy } from '@nestjs/common';
import { Pool, PoolClient, QueryConfig, QueryResult } from 'pg';

import { CONTROL_DB_POOL } from './database.constants';

export type Sql = string | QueryConfig<any>;

@Injectable()
export class ControlDbService implements OnModuleDestroy {
  private readonly logger = new Logger(ControlDbService.name);

  constructor(@Inject(CONTROL_DB_POOL) private readonly pool: Pool) {}

  async onModuleDestroy(): Promise<void> {
    await this.pool.end();
  }

  async query<T = any>(queryText: Sql, params?: any[]): Promise<QueryResult<T>> {
    try {
      return await this.pool.query<T>(queryText as any, params);
    } catch (error) {
      this.logger.error('Query failed', { queryText, params, error });
      throw error;
    }
  }

  /**
   * Execute the provided handler within a database transaction.
   * Ensures the connection is always released, even when an error occurs.
   */
  async runInTransaction<T>(handler: (client: PoolClient) => Promise<T>): Promise<T> {
    const client = await this.pool.connect();
    try {
      await client.query('BEGIN');
      const result = await handler(client);
      await client.query('COMMIT');
      return result;
    } catch (error) {
      await client.query('ROLLBACK');
      this.logger.error('Transaction rolled back', { error });
      throw error;
    } finally {
      client.release();
    }
  }
}


