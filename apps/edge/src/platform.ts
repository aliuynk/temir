import { DurableObject } from 'cloudflare:workers';

import type { Env } from './env';

/**
 * Instance-wide state that belongs to no single workspace: the payment provider's product id
 * and an index of payments, so a refund or dispute (which names only the payment) finds its
 * workspace. Touched only by top-ups, refunds and the operator API, never by model calls.
 */
export class Platform extends DurableObject<Env> {
  private sql: SqlStorage;

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    this.sql = ctx.storage.sql;
    this.sql.exec(`
      CREATE TABLE IF NOT EXISTS settings (k TEXT PRIMARY KEY, v TEXT NOT NULL) WITHOUT ROWID;
      CREATE TABLE IF NOT EXISTS payments (
        id TEXT PRIMARY KEY, ts INTEGER NOT NULL, workspace TEXT NOT NULL,
        usd_micros INTEGER NOT NULL, refunded_micros INTEGER NOT NULL DEFAULT 0,
        status TEXT NOT NULL) WITHOUT ROWID;
    `);
  }

  async setting(key: string): Promise<string | null> {
    const row = this.sql
      .exec<{ v: string }>('SELECT v FROM settings WHERE k = ?', key)
      .toArray()[0];
    return row?.v ?? null;
  }

  async setSetting(key: string, value: string): Promise<void> {
    this.sql.exec(
      'INSERT INTO settings (k, v) VALUES (?, ?) ON CONFLICT(k) DO UPDATE SET v = excluded.v',
      key,
      value,
    );
  }

  /** Remember a paid top-up. Returns false when it was already recorded. */
  async recordPayment(input: {
    id: string;
    workspace: string;
    usd_micros: number;
  }): Promise<boolean> {
    const before = this.sql.exec('SELECT 1 FROM payments WHERE id = ?', input.id).toArray().length;
    if (before) return false;
    this.sql.exec(
      'INSERT INTO payments (id, ts, workspace, usd_micros, status) VALUES (?, ?, ?, ?, ?)',
      input.id,
      Date.now(),
      input.workspace,
      input.usd_micros,
      'paid',
    );
    return true;
  }

  async payment(
    id: string,
  ): Promise<{ workspace: string; usd_micros: number; refunded_micros: number } | null> {
    const row = this.sql
      .exec<{ workspace: string; usd_micros: number; refunded_micros: number }>(
        'SELECT workspace, usd_micros, refunded_micros FROM payments WHERE id = ?',
        id,
      )
      .toArray()[0];
    return row ?? null;
  }

  async markPayment(id: string, status: string, refundedMicros = 0): Promise<void> {
    this.sql.exec(
      'UPDATE payments SET status = ?, refunded_micros = refunded_micros + ? WHERE id = ?',
      status,
      refundedMicros,
      id,
    );
  }

  async summary(): Promise<{
    payments: number;
    paid_usd_micros: number;
    refunded_usd_micros: number;
    workspaces: number;
    recent: { id: string; ts: number; workspace: string; usd_micros: number; status: string }[];
  }> {
    const totals = this.sql
      .exec<{ n: number; paid: number | null; refunded: number | null; ws: number }>(
        'SELECT COUNT(*) AS n, SUM(usd_micros) AS paid, SUM(refunded_micros) AS refunded, COUNT(DISTINCT workspace) AS ws FROM payments',
      )
      .one();
    const recent = this.sql
      .exec<{ id: string; ts: number; workspace: string; usd_micros: number; status: string }>(
        'SELECT id, ts, workspace, usd_micros, status FROM payments ORDER BY ts DESC LIMIT 25',
      )
      .toArray()
      .map((r) => ({ ...r }));
    return {
      payments: Number(totals.n ?? 0),
      paid_usd_micros: Number(totals.paid ?? 0),
      refunded_usd_micros: Number(totals.refunded ?? 0),
      workspaces: Number(totals.ws ?? 0),
      recent,
    };
  }
}
