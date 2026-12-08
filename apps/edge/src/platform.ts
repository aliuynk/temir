import { DurableObject } from 'cloudflare:workers';

import { catalogCheck } from './billing';
import { findModel } from './catalog';
import type { Env } from './env';
import {
  balanceAlerts,
  CHECKOUT_HOLD_MS,
  costOf,
  DAY_MS,
  gapLevel,
  reconcile,
  shouldSend,
  spikeAlert,
  topUpAllowance,
  TOPUP_WINDOW_MS,
  usdText,
  type Alert,
  type Snapshot,
  type TopUpAllowance,
} from './guard';
import { workspace } from './http';
import { hashSecret } from './ids';
import { notify } from './notify';
import { dodoBase, dodoMode, provisionWebhook } from './payments';
import { decryptSecret, encryptSecret } from './secrets';
import { falBalance, openRouterSpend } from './upstream';

const HOUR = 3_600_000;
/** Workspaces read in one hourly sweep. Past this, the sweep says so and the plan needs a look. */
const MAX_SWEEP = 400;
/** Workspaces read at once during the sweep. */
const SWEEP_CONCURRENCY = 8;
/** Hourly readings kept: a little over a week, for the weekly averages. */
const SNAPSHOT_DAYS = 8;

/** Sales switches the Worker checks before every Temir-sold call (cached for a minute). */
export interface Controls {
  /** Every Temir-sold model is stopped, with the reason. */
  paused: { reason: string; at: number; auto: boolean } | null;
  /** Models stopped one by one: id → reason. */
  disabled: Record<string, { reason: string; at: number; auto: boolean }>;
}

export interface AccountRow {
  workspace: string;
  registered_at: number;
  disputes: number;
  open_disputes: number;
  lost_disputes: number;
  limit_micros: number | null;
}

export interface TickReport {
  hour: number;
  skipped?: boolean;
  /** False when some workspace could not be read: no reading is kept and nothing is paused. */
  complete?: boolean;
  workspaces: number;
  liability_usd_micros: number;
  held_usd_micros: number;
  billed: { openrouter: number; fal: number };
  providers: {
    openrouter: { usage: number | null; balance: number | null; error?: string } | null;
    fal: { balance: number | null; error?: string } | null;
  };
  reconciliation: ReturnType<typeof reconcile>;
  alerts: Alert[];
  sent: number;
}

interface WebhookSetting {
  id: string;
  url: string;
  secret: string;
}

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
    this.sql.exec(`
      CREATE INDEX IF NOT EXISTS payments_ws ON payments(workspace, ts);
      -- Workspaces that ever held spendable credit: the ones the hourly sweep reads.
      CREATE TABLE IF NOT EXISTS accounts (
        workspace TEXT PRIMARY KEY, registered_at INTEGER NOT NULL,
        disputes INTEGER NOT NULL DEFAULT 0, open_disputes INTEGER NOT NULL DEFAULT 0,
        lost_disputes INTEGER NOT NULL DEFAULT 0, limit_micros INTEGER) WITHOUT ROWID;
      -- Checkouts opened and not yet paid count against a workspace's top-up limit.
      CREATE TABLE IF NOT EXISTS checkouts (
        id TEXT PRIMARY KEY, workspace TEXT NOT NULL, ts INTEGER NOT NULL,
        micros INTEGER NOT NULL, test INTEGER NOT NULL, payment_id TEXT) WITHOUT ROWID;
      CREATE INDEX IF NOT EXISTS checkouts_ws ON checkouts(workspace, ts);
      CREATE TABLE IF NOT EXISTS disputes (
        id TEXT PRIMARY KEY, workspace TEXT NOT NULL, payment_id TEXT NOT NULL,
        status TEXT NOT NULL, ts INTEGER NOT NULL) WITHOUT ROWID;
      -- One reading an hour: what customers were billed, what the upstreams report.
      CREATE TABLE IF NOT EXISTS readings (
        ts INTEGER PRIMARY KEY, hour INTEGER NOT NULL, or_usage INTEGER, or_balance INTEGER,
        fal_balance INTEGER, billed_or INTEGER NOT NULL, billed_fal INTEGER NOT NULL,
        liability INTEGER NOT NULL, held INTEGER NOT NULL, workspaces INTEGER NOT NULL);
      CREATE TABLE IF NOT EXISTS alerts (
        key TEXT PRIMARY KEY, level TEXT NOT NULL, message TEXT NOT NULL, first_ts INTEGER NOT NULL,
        last_ts INTEGER NOT NULL, sent_ts INTEGER, resolved_ts INTEGER) WITHOUT ROWID;
    `);
    // Whether a payment came from Dodo's test mode. Rows from before this column are test
    // payments: no live payment had been taken on temir.ai when it was added.
    const columns = this.sql.exec<{ name: string }>('PRAGMA table_info(payments)').toArray();
    if (!columns.some((c) => c.name === 'test'))
      this.sql.exec('ALTER TABLE payments ADD COLUMN test INTEGER NOT NULL DEFAULT 1');
  }

  /** One registration at a time, so two first checkouts do not create two endpoints. */
  private webhookJob: Promise<{ id: string; url: string; created: boolean }> | null = null;

  private webhookKey() {
    return `dodo_webhook:${dodoBase(this.env)}`;
  }

  /**
   * Make sure Dodo posts payment events to `url`, registering the endpoint the first time.
   * The signing secret is stored encrypted with the master key, like provider keys.
   */
  async dodoWebhook(url: string): Promise<{ id: string; url: string; created: boolean }> {
    const known = await this.setting(this.webhookKey());
    if (known) {
      const parsed = JSON.parse(known) as WebhookSetting;
      if (parsed.url === url) return { id: parsed.id, url, created: false };
    }
    this.webhookJob ??= (async () => {
      try {
        const hook = await provisionWebhook(this.env, url);
        const value: WebhookSetting = {
          id: hook.id,
          url,
          secret: await encryptSecret(hook.secret, this.env.TEMIR_MASTER_KEY),
        };
        await this.setSetting(this.webhookKey(), JSON.stringify(value));
        console.log(
          `Dodo ${dodoMode(this.env)} webhook ${hook.created ? 'created' : 'found'}: ${hook.id}`,
        );
        return { id: hook.id, url, created: hook.created };
      } finally {
        this.webhookJob = null;
      }
    })();
    return this.webhookJob;
  }

  /** The signing secret of the registered endpoint, if there is one. */
  async dodoWebhookSecret(): Promise<string | null> {
    const known = await this.setting(this.webhookKey());
    if (!known) return null;
    return decryptSecret((JSON.parse(known) as WebhookSetting).secret, this.env.TEMIR_MASTER_KEY);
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
    test: boolean;
    checkout?: string;
  }): Promise<boolean> {
    const before = this.sql.exec('SELECT 1 FROM payments WHERE id = ?', input.id).toArray().length;
    if (before) return false;
    // The checkout it paid for stops counting as open: the payment counts instead.
    if (input.checkout)
      this.sql.exec(
        'UPDATE checkouts SET payment_id = ? WHERE id = ? AND workspace = ?',
        input.id,
        input.checkout,
        input.workspace,
      );
    if (!input.test) this.registerAccount(input.workspace);
    this.sql.exec(
      'INSERT INTO payments (id, ts, workspace, usd_micros, status, test) VALUES (?, ?, ?, ?, ?, ?)',
      input.id,
      Date.now(),
      input.workspace,
      input.usd_micros,
      'paid',
      input.test ? 1 : 0,
    );
    return true;
  }

  async payment(id: string): Promise<{
    workspace: string;
    usd_micros: number;
    refunded_micros: number;
    test: boolean;
  } | null> {
    const row = this.sql
      .exec<{ workspace: string; usd_micros: number; refunded_micros: number; test: number }>(
        'SELECT workspace, usd_micros, refunded_micros, test FROM payments WHERE id = ?',
        id,
      )
      .toArray()[0];
    return row ? { ...row, test: row.test === 1 } : null;
  }

  async markPayment(id: string, status: string, refundedMicros = 0): Promise<void> {
    this.sql.exec(
      'UPDATE payments SET status = ?, refunded_micros = refunded_micros + ? WHERE id = ?',
      status,
      refundedMicros,
      id,
    );
  }

  /** Ledger totals for the operator. Test payments are counted apart: no money moved. */
  async summary(): Promise<{
    payments: number;
    paid_usd_micros: number;
    refunded_usd_micros: number;
    workspaces: number;
    test_payments: number;
    test_usd_micros: number;
    recent: {
      id: string;
      ts: number;
      workspace: string;
      usd_micros: number;
      status: string;
      test: boolean;
    }[];
  }> {
    const totals = this.sql
      .exec<{
        n: number | null;
        paid: number | null;
        refunded: number | null;
        ws: number;
        tn: number | null;
        tpaid: number | null;
      }>(
        `SELECT SUM(test = 0) AS n,
           SUM(CASE WHEN test = 0 THEN usd_micros ELSE 0 END) AS paid,
           SUM(CASE WHEN test = 0 THEN refunded_micros ELSE 0 END) AS refunded,
           COUNT(DISTINCT CASE WHEN test = 0 THEN workspace END) AS ws,
           SUM(test = 1) AS tn,
           SUM(CASE WHEN test = 1 THEN usd_micros ELSE 0 END) AS tpaid
         FROM payments`,
      )
      .one();
    const recent = this.sql
      .exec<{
        id: string;
        ts: number;
        workspace: string;
        usd_micros: number;
        status: string;
        test: number;
      }>(
        'SELECT id, ts, workspace, usd_micros, status, test FROM payments ORDER BY ts DESC LIMIT 25',
      )
      .toArray()
      .map((r) => ({ ...r, test: r.test === 1 }));
    return {
      payments: Number(totals.n ?? 0),
      paid_usd_micros: Number(totals.paid ?? 0),
      refunded_usd_micros: Number(totals.refunded ?? 0),
      workspaces: Number(totals.ws ?? 0),
      test_payments: Number(totals.tn ?? 0),
      test_usd_micros: Number(totals.tpaid ?? 0),
      recent,
    };
  }

  // ─────────────────────────── accounts ───────────────────────────

  /** Start watching a workspace that holds spendable credit. Idempotent. */
  async register(ws: string): Promise<void> {
    this.registerAccount(ws);
  }

  private registerAccount(ws: string): void {
    this.sql.exec(
      'INSERT INTO accounts (workspace, registered_at) VALUES (?, ?) ON CONFLICT(workspace) DO NOTHING',
      ws,
      Date.now(),
    );
  }

  async account(ws: string): Promise<AccountRow> {
    const row = this.sql
      .exec<{
        workspace: string;
        registered_at: number;
        disputes: number;
        open_disputes: number;
        lost_disputes: number;
        limit_micros: number | null;
      }>('SELECT * FROM accounts WHERE workspace = ?', ws)
      .toArray()[0];
    return row
      ? { ...row, limit_micros: row.limit_micros === null ? null : Number(row.limit_micros) }
      : {
          workspace: ws,
          registered_at: 0,
          disputes: 0,
          open_disputes: 0,
          lost_disputes: 0,
          limit_micros: null,
        };
  }

  /** The operator's top-up limit for one workspace (per 30 days), or null for the default tiers. */
  async setLimit(ws: string, micros: number | null): Promise<AccountRow> {
    this.registerAccount(ws);
    this.sql.exec('UPDATE accounts SET limit_micros = ? WHERE workspace = ?', micros, ws);
    return this.account(ws);
  }

  // ─────────────────────────── top-ups ────────────────────────────

  /** How much a workspace may add right now, in the given payment mode. */
  async allowance(
    ws: string,
    test: boolean,
    frozen: string | null = null,
  ): Promise<TopUpAllowance> {
    const now = Date.now();
    const account = await this.account(ws);
    const first = this.sql
      .exec<{ ts: number | null }>(
        'SELECT MIN(ts) AS ts FROM payments WHERE workspace = ? AND test = ?',
        ws,
        test ? 1 : 0,
      )
      .one();
    const paid = this.sql
      .exec<{ usd: number | null }>(
        'SELECT SUM(usd_micros) AS usd FROM payments WHERE workspace = ? AND test = ? AND ts >= ?',
        ws,
        test ? 1 : 0,
        now - TOPUP_WINDOW_MS,
      )
      .one();
    const open = this.sql
      .exec<{ usd: number | null; n: number }>(
        `SELECT SUM(micros) AS usd, COUNT(*) AS n FROM checkouts
         WHERE workspace = ? AND test = ? AND payment_id IS NULL AND ts >= ?`,
        ws,
        test ? 1 : 0,
        now - CHECKOUT_HOLD_MS,
      )
      .one();
    return topUpAllowance(
      {
        first_paid_at: first.ts === null ? null : Number(first.ts),
        disputes: account.disputes,
        limit_micros: account.limit_micros,
        frozen,
      },
      Number(paid.usd ?? 0),
      { micros: Number(open.usd ?? 0), count: Number(open.n ?? 0) },
      now,
    );
  }

  /**
   * Hold room for a checkout under the workspace's limit, or say why there is none. The check
   * and the hold happen in one step, so checkouts opened at the same moment cannot both fit.
   */
  async reserveCheckout(input: {
    workspace: string;
    micros: number;
    test: boolean;
    frozen: string | null;
  }): Promise<{ ok: true; id: string } | { ok: false; error: string; allowance: TopUpAllowance }> {
    const allowance = await this.allowance(input.workspace, input.test, input.frozen);
    if (allowance.blocked) return { ok: false, error: allowance.blocked, allowance };
    if (input.micros > allowance.max_micros)
      return {
        ok: false,
        error: `This workspace can add up to $${Math.floor(allowance.max_micros / 1e6)} right now (limit $${allowance.window_micros / 1e6} per 30 days).`,
        allowance,
      };
    const id = `chk_${crypto.randomUUID().replace(/-/g, '').slice(0, 20)}`;
    this.sql.exec(
      'INSERT INTO checkouts (id, workspace, ts, micros, test) VALUES (?, ?, ?, ?, ?)',
      id,
      input.workspace,
      Date.now(),
      input.micros,
      input.test ? 1 : 0,
    );
    // Unpaid checkouts older than a week tell nothing any more.
    this.sql.exec(
      'DELETE FROM checkouts WHERE payment_id IS NULL AND ts < ?',
      Date.now() - 7 * DAY_MS,
    );
    return { ok: true, id };
  }

  /** The payment provider refused the checkout: give its room back. */
  async releaseCheckout(id: string): Promise<void> {
    this.sql.exec('DELETE FROM checkouts WHERE id = ? AND payment_id IS NULL', id);
  }

  // ─────────────────────────── disputes ───────────────────────────

  /**
   * Record a dispute's state. Returns what the workspace's credit should do: stay frozen while
   * any dispute is open or was lost, thaw when the last one is won.
   */
  async noteDispute(input: {
    id: string;
    workspace: string;
    payment_id: string;
    status: 'opened' | 'won' | 'lost';
  }): Promise<{ changed: boolean; freeze: boolean }> {
    this.registerAccount(input.workspace);
    const row = this.sql
      .exec<{ status: string }>('SELECT status FROM disputes WHERE id = ?', input.id)
      .toArray()[0];
    let changed = false;
    if (input.status === 'opened') {
      if (!row) {
        this.sql.exec(
          'INSERT INTO disputes (id, workspace, payment_id, status, ts) VALUES (?, ?, ?, ?, ?)',
          input.id,
          input.workspace,
          input.payment_id,
          'open',
          Date.now(),
        );
        this.sql.exec(
          'UPDATE accounts SET disputes = disputes + 1, open_disputes = open_disputes + 1 WHERE workspace = ?',
          input.workspace,
        );
        changed = true;
      }
    } else if (row?.status === 'open') {
      this.sql.exec('UPDATE disputes SET status = ? WHERE id = ?', input.status, input.id);
      this.sql.exec(
        `UPDATE accounts SET open_disputes = MAX(0, open_disputes - 1),
           lost_disputes = lost_disputes + ? WHERE workspace = ?`,
        input.status === 'lost' ? 1 : 0,
        input.workspace,
      );
      changed = true;
    }
    const account = await this.account(input.workspace);
    return { changed, freeze: account.open_disputes > 0 || account.lost_disputes > 0 };
  }

  // ─────────────────────────── controls ───────────────────────────

  async controls(): Promise<Controls> {
    const paused = await this.setting('paused');
    const disabled = await this.setting('disabled_models');
    return {
      paused: paused ? (JSON.parse(paused) as Controls['paused']) : null,
      disabled: disabled ? (JSON.parse(disabled) as Controls['disabled']) : {},
    };
  }

  /** Stop every Temir-sold call. `auto` marks a stop the monitor made by itself. */
  async pause(reason: string, auto = false): Promise<Controls> {
    const current = await this.controls();
    if (!current.paused)
      await this.setSetting(
        'paused',
        JSON.stringify({ reason: reason.slice(0, 300), at: Date.now(), auto }),
      );
    return this.controls();
  }

  async resume(): Promise<Controls> {
    const now = Date.now();
    this.sql.exec("DELETE FROM settings WHERE k = 'paused' OR k LIKE 'gap_streak:%'");
    // A resume is a person's decision that the gap so far is explained: compare only readings
    // from now on, or the same 24 hours would stop sales again at the next check.
    await this.setSetting('reconcile_from', String(now));
    this.sql.exec(
      "UPDATE alerts SET resolved_ts = ? WHERE key LIKE 'gap:%' AND resolved_ts IS NULL",
      now,
    );
    return this.controls();
  }

  async setModel(id: string, enabled: boolean, reason = '', auto = false): Promise<Controls> {
    const { disabled } = await this.controls();
    if (enabled) delete disabled[id];
    else
      disabled[id] ??= {
        reason: reason.slice(0, 300) || 'stopped by the operator',
        at: Date.now(),
        auto,
      };
    await this.setSetting('disabled_models', JSON.stringify(disabled));
    return this.controls();
  }

  // ──────────────────────────── alerts ────────────────────────────

  /**
   * Record alerts and send the ones that are new or due again. Keys starting with `event:` are
   * one-off events, sent once. With `scope`, standing alerts
   * whose key starts with it and that were not raised again are marked resolved.
   */
  async raise(alerts: Alert[], scope?: string[]): Promise<number> {
    const now = Date.now();
    const due: Alert[] = [];
    for (const alert of alerts) {
      const previous = this.sql
        .exec<{ level: string; sent_ts: number | null; resolved_ts: number | null }>(
          'SELECT level, sent_ts, resolved_ts FROM alerts WHERE key = ?',
          alert.key,
        )
        .toArray()[0];
      // Events (a dispute, a refund that leaves a debt) are sent once and closed at once.
      const event = alert.key.startsWith('event:');
      const send = event ? !previous : shouldSend(alert, previous ?? null, now);
      if (send) due.push(alert);
      console.error(`Temir alert [${alert.level}] ${alert.key}: ${alert.message}`);
      this.sql.exec(
        `INSERT INTO alerts (key, level, message, first_ts, last_ts, sent_ts, resolved_ts)
         VALUES (?, ?, ?, ?, ?, ?, NULL)
         ON CONFLICT(key) DO UPDATE SET level = excluded.level, message = excluded.message,
           last_ts = excluded.last_ts, resolved_ts = NULL,
           first_ts = CASE WHEN alerts.resolved_ts IS NULL THEN alerts.first_ts ELSE excluded.first_ts END,
           sent_ts = CASE WHEN ? THEN excluded.last_ts ELSE alerts.sent_ts END`,
        alert.key,
        alert.level,
        alert.message,
        now,
        now,
        send ? now : null,
        send ? 1 : 0,
      );
      if (event) this.sql.exec('UPDATE alerts SET resolved_ts = ? WHERE key = ?', now, alert.key);
    }
    if (scope) {
      const raised = new Set(alerts.map((a) => a.key));
      for (const row of this.sql
        .exec<{ key: string }>('SELECT key FROM alerts WHERE resolved_ts IS NULL')
        .toArray())
        if (scope.some((s) => row.key.startsWith(s)) && !raised.has(row.key))
          this.sql.exec('UPDATE alerts SET resolved_ts = ? WHERE key = ?', now, row.key);
    }
    this.sql.exec(
      'DELETE FROM alerts WHERE resolved_ts IS NOT NULL AND resolved_ts < ?',
      now - 30 * DAY_MS,
    );
    if (due.length) await notify(this.env, due);
    return due.length;
  }

  async alerts(): Promise<
    {
      key: string;
      level: string;
      message: string;
      first_ts: number;
      last_ts: number;
      sent_ts: number | null;
      resolved_ts: number | null;
    }[]
  > {
    return this.sql
      .exec<{
        key: string;
        level: string;
        message: string;
        first_ts: number;
        last_ts: number;
        sent_ts: number | null;
        resolved_ts: number | null;
      }>('SELECT * FROM alerts ORDER BY resolved_ts IS NULL DESC, last_ts DESC LIMIT 50')
      .toArray();
  }

  // ───────────────────────────── monitor ──────────────────────────

  /**
   * The hourly check, run by the cron trigger. It reads every workspace that holds credit (what
   * they owe and were billed), asks OpenRouter and fal what they charged, and compares the two.
   * Temir bills every call at cost plus the markup, so an upstream spending more than the bill
   * less the markup means calls went unbilled: past a threshold, sales stop until a person looks.
   * It also warns when an upstream balance runs low, spending jumps, or a workspace owes money,
   * and once a day stops image and video models whose upstream price rose above the catalogue.
   */
  async tick(force = false): Promise<TickReport> {
    const now = Date.now();
    const hour = Math.floor(now / HOUR);
    const last = Number((await this.setting('tick_hour')) ?? -1);
    const empty = {
      hour,
      workspaces: 0,
      liability_usd_micros: 0,
      held_usd_micros: 0,
      billed: { openrouter: 0, fal: 0 },
      providers: { openrouter: null, fal: null },
      reconciliation: [],
      alerts: [],
      sent: 0,
    };
    if (!force && last === hour) return { ...empty, skipped: true };
    // Calls settled in the stats hours after the previous reading and before this one.
    const swept = await this.setting('swept_hour');
    const to = hour - 1;
    const from = swept === null ? to : Number(swept) + 1;
    const alerts: Alert[] = [];

    // ── what customers hold and were billed ──
    const accounts = this.sql
      .exec<{ workspace: string }>(
        'SELECT workspace FROM accounts ORDER BY workspace LIMIT ?',
        MAX_SWEEP + 1,
      )
      .toArray()
      .map((r) => r.workspace);
    if (accounts.length > MAX_SWEEP)
      alerts.push({
        key: 'sweep:incomplete',
        level: 'warn',
        message: `More than ${MAX_SWEEP} workspaces hold credit; the hourly check read only the first ${MAX_SWEEP}. Its totals are incomplete until the sweep is split up.`,
      });
    let liability = 0;
    let held = 0;
    const billed = { openrouter: 0, fal: 0 };
    const owing: { ws: string; balance: number }[] = [];
    let read = 0;
    let failed = 0;
    const list = accounts.slice(0, MAX_SWEEP);
    for (let i = 0; i < list.length; i += SWEEP_CONCURRENCY) {
      await Promise.all(
        list.slice(i, i + SWEEP_CONCURRENCY).map(async (ws) => {
          try {
            const summary = await workspace(this.env, ws).ledgerSummary(from, to);
            read += 1;
            // A workspace that no longer exists holds and spends nothing.
            if (!summary.ok) return;
            liability += Math.max(0, summary.balance_usd_micros);
            held += summary.held_usd_micros;
            if (from <= to) {
              billed.openrouter += summary.billed.openrouter;
              billed.fal += summary.billed.fal;
            }
            if (summary.balance_usd_micros < -10_000)
              owing.push({ ws, balance: summary.balance_usd_micros });
          } catch (error) {
            failed += 1;
            console.error(`Hourly check could not read ${ws}: ${(error as Error).message}`);
          }
        }),
      );
    }
    if (failed > 0)
      alerts.push({
        key: 'sweep:errors',
        level: 'warn',
        message: `The hourly check could not read ${failed} of ${list.length} workspaces. It keeps no reading this hour and counts those calls in the next complete one.`,
      });
    // A partial sweep would undercount what customers were billed and show a false gap,
    // so only a complete one becomes a reading for the reconciliation.
    const complete = failed === 0 && accounts.length <= MAX_SWEEP;

    // ── what the upstreams say ──
    const or = this.env.OPENROUTER_API_KEY ? await openRouterSpend(this.env) : null;
    const fal = this.env.FAL_KEY ? await falBalance(this.env) : null;
    if (or?.error)
      alerts.push({
        key: 'provider:openrouter',
        level: 'warn',
        message: `OpenRouter could not be read: ${or.error}`,
      });
    if (fal?.error)
      alerts.push({
        key: 'provider:fal',
        level: 'warn',
        message: `fal could not be read: ${fal.error}`,
      });

    if (complete) {
      this.sql.exec(
        `INSERT INTO readings (ts, hour, or_usage, or_balance, fal_balance, billed_or, billed_fal, liability, held, workspaces)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        now,
        hour,
        or?.usage ?? null,
        or?.balance ?? null,
        fal?.balance ?? null,
        billed.openrouter,
        billed.fal,
        liability,
        held,
        read,
      );
      this.sql.exec('DELETE FROM readings WHERE ts < ?', now - SNAPSHOT_DAYS * DAY_MS);
      await this.setSetting('swept_hour', String(Math.max(to, Number(swept ?? to))));
    }
    await this.setSetting('tick_hour', String(hour));

    // ── reconcile the last 24 hours (or since the operator last resumed sales) ──
    const reconcileFrom = Math.max(
      now - DAY_MS,
      Number((await this.setting('reconcile_from')) ?? 0),
    );
    const reconciliation = reconcile(this.readings(reconcileFrom));
    for (const r of reconciliation) {
      const level = gapLevel(r);
      // A stop needs two readings in a row: one late upstream figure must not halt sales.
      // Only a new reading moves the streak: re-reading the same figures is not a second strike.
      const streakKey = `gap_streak:${r.upstream}`;
      const previous = Number((await this.setting(streakKey)) ?? 0);
      const streak = !complete ? previous : level === 'stop' ? previous + 1 : 0;
      if (complete) await this.setSetting(streakKey, String(streak));
      if (level === 'ok') continue;
      const name = r.upstream === 'openrouter' ? 'OpenRouter' : 'fal';
      const message = `${name} charged ${usdText(r.spent)} over the last ${r.hours} hours, but Temir billed customers for only ${usdText(r.expected)} of upstream cost: ${usdText(r.gap)} went unbilled.`;
      if (level === 'stop' && streak >= 2) {
        if (complete) await this.pause(`Unbilled upstream spend: ${message}`, true);
        alerts.push({
          key: `gap:${r.upstream}`,
          level: 'critical',
          message: `${message} Temir stopped selling models. Find the cause, then run \`pnpm ops resume\`. If nothing else uses this upstream key, replace it: it may have leaked.`,
        });
      } else if (level === 'stop')
        alerts.push({
          key: `gap:${r.upstream}`,
          level: 'critical',
          message: `${message} If the next hourly check finds the same, Temir stops selling models.`,
        });
      else
        alerts.push({
          key: `gap:${r.upstream}`,
          level: 'warn',
          message: `${message} Keep an eye on it; past ${usdText(20_000_000)} and a quarter of the spend, sales stop.`,
        });
    }

    // ── upstream balances ──
    const week = this.readings(now - 7 * DAY_MS);
    const spent = (upstream: 'openrouter' | 'fal', since: number) => {
      const rows = week.filter((s) => s.ts >= since);
      const r = reconcile(rows).find((x) => x.upstream === upstream)!;
      // Without upstream readings, fall back to what was billed, less the markup.
      const billedCost = costOf(
        rows
          .slice(1)
          .reduce((n, s) => n + (upstream === 'openrouter' ? s.billed_or : s.billed_fal), 0),
      );
      return Math.max(r.spent, Math.round(billedCost));
    };
    alerts.push(
      ...balanceAlerts(
        'openrouter',
        or?.balance ?? null,
        spent('openrouter', now - 7 * DAY_MS),
        spent('openrouter', now - DAY_MS),
      ),
      ...balanceAlerts(
        'fal',
        fal?.balance ?? null,
        spent('fal', now - 7 * DAY_MS),
        spent('fal', now - DAY_MS),
      ),
    );

    // ── spending that jumps ──
    // A reading after a skipped one covers more than an hour: compare per hour.
    const lastHour = Math.round((billed.openrouter + billed.fal) / Math.max(1, to - from + 1));
    // Average per hour over the readings before this one (one reading an hour).
    const weekRows = week.filter((s) => s.ts < now);
    const weekAverage = weekRows.length
      ? weekRows.reduce((n, s) => n + s.billed_or + s.billed_fal, 0) / weekRows.length
      : 0;
    const spike = spikeAlert(lastHour, weekAverage);
    if (spike) alerts.push(spike);

    // ── workspaces that owe money ──
    for (const { ws, balance } of owing)
      alerts.push({
        key: `owed:${ws}`,
        level: 'warn',
        message: `Workspace ${ws} owes ${usdText(-balance)}: a refund or dispute took back credit it had already spent. Its model calls are refused until it is paid back.`,
      });

    // ── a new alert channel says hello, so the operator knows it reaches them ──
    // Sent on its own and remembered only once delivered: an address still waiting for its
    // verification click gets the hello at the first check after the click.
    const channels = [this.env.ALERT_WEBHOOK_URL, this.env.ALERT_EMAIL_TO]
      .map((c) => (c ?? '').trim())
      .join('|');
    if (channels !== '|') {
      const target = (await hashSecret(channels)).slice(0, 16);
      if ((await this.setting('alert_target')) !== target) {
        const hello: Alert = {
          key: `hello:${target}`,
          level: 'info',
          message:
            'Temir alerts reach this channel. You will hear from it again only when money needs a look: a low upstream balance, unbilled spend, a dispute, a spike, or a model stopped for its price.',
        };
        const delivered = await notify(this.env, [hello]);
        console.log(`Alert channel hello ${delivered ? 'delivered' : 'not delivered yet'}`);
        if (delivered) await this.setSetting('alert_target', target);
      }
    }

    // ── once a day: upstream prices against the catalogue ──
    const priceScope: string[] = [];
    const lastPrices = Number((await this.setting('prices_checked_at')) ?? 0);
    if ((this.env.OPENROUTER_API_KEY || this.env.FAL_KEY) && now - lastPrices >= 23 * HOUR) {
      priceScope.push('price:');
      alerts.push(...(await this.checkPrices()));
      await this.setSetting('prices_checked_at', String(now));
    }

    const sent = await this.raise(alerts, [
      'gap:',
      'balance:',
      'provider:',
      'spend:',
      'owed:',
      'sweep:',
      ...priceScope,
    ]);
    return {
      hour,
      complete,
      workspaces: read,
      liability_usd_micros: liability,
      held_usd_micros: held,
      billed,
      providers: {
        openrouter: or
          ? { usage: or.usage, balance: or.balance, ...(or.error ? { error: or.error } : {}) }
          : null,
        fal: fal ? { balance: fal.balance, ...(fal.error ? { error: fal.error } : {}) } : null,
      },
      reconciliation,
      alerts,
      sent,
    };
  }

  /**
   * Image and video models are billed from the catalogue's unit cost, so an upstream price
   * rise would sell them below cost: stop those models until the catalogue is updated. Text
   * models need no stop, since OpenRouter's max_price already refuses dearer providers.
   */
  private async checkPrices(): Promise<Alert[]> {
    const result = await catalogCheck(this.env);
    const alerts: Alert[] = [];
    const { disabled } = await this.controls();
    for (const row of result.rows) {
      const model = findModel(row.id);
      if (!model) continue;
      if (row.ok === false) {
        if (model.kind !== 'text') {
          if (!disabled[model.id])
            await this.setModel(model.id, false, 'upstream price rose above the catalogue', true);
          alerts.push({
            key: `price:${model.id}`,
            level: 'warn',
            message: `${model.name}: the upstream price rose above the catalogue's, so Temir stopped selling it. Update its price in catalog.ts, deploy, then run \`pnpm ops model ${model.id} on\`.`,
          });
        } else
          alerts.push({
            key: `price:${model.id}`,
            level: 'info',
            message: `${model.name}: OpenRouter lists a higher price than the catalogue. Calls only go to providers at or under the catalogue price, so some may fail until the catalogue is updated.`,
          });
      } else if (row.ok === true && disabled[model.id]?.auto) {
        // The price came back down: undo the monitor's own stop, never an operator's.
        await this.setModel(model.id, true);
      }
    }
    return alerts;
  }

  private readings(since: number): Snapshot[] {
    return this.sql
      .exec<{
        hour: number;
        ts: number;
        or_usage: number | null;
        fal_balance: number | null;
        billed_or: number;
        billed_fal: number;
      }>(
        'SELECT hour, ts, or_usage, fal_balance, billed_or, billed_fal FROM readings WHERE ts >= ? ORDER BY ts',
        since,
      )
      .toArray()
      .map((r) => ({
        hour: Number(r.hour),
        ts: Number(r.ts),
        or_usage: r.or_usage === null ? null : Number(r.or_usage),
        fal_balance: r.fal_balance === null ? null : Number(r.fal_balance),
        billed_or: Number(r.billed_or),
        billed_fal: Number(r.billed_fal),
      }));
  }

  /** The operator's view: sales switches, the latest reading, open alerts. */
  async monitor(): Promise<{
    controls: Controls;
    accounts: number;
    latest: Record<string, unknown> | null;
    reconciliation: ReturnType<typeof reconcile>;
    alerts: Awaited<ReturnType<Platform['alerts']>>;
  }> {
    const latest =
      this.sql.exec('SELECT * FROM readings ORDER BY ts DESC LIMIT 1').toArray()[0] ?? null;
    return {
      controls: await this.controls(),
      accounts: Number(this.sql.exec<{ n: number }>('SELECT COUNT(*) AS n FROM accounts').one().n),
      latest: latest as Record<string, unknown> | null,
      reconciliation: reconcile(
        this.readings(
          Math.max(Date.now() - DAY_MS, Number((await this.setting('reconcile_from')) ?? 0)),
        ),
      ),
      alerts: (await this.alerts()).filter((a) => a.resolved_ts === null),
    };
  }
}
