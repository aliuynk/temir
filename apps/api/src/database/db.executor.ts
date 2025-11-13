import type { PoolClient, QueryConfig, QueryResult, QueryResultRow } from 'pg';

export type Sql = string | QueryConfig<any>;

export interface DbExecutor {
  query<R extends QueryResultRow = any>(queryText: Sql, params?: any[]): Promise<QueryResult<R>>;
}

export function wrapPoolClient(client: PoolClient): DbExecutor {
  return {
    query<R extends QueryResultRow = any>(queryText: Sql, params?: any[]) {
      return client.query<R>(queryText as any, params);
    },
  };
}


