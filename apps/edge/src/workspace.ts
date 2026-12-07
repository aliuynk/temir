import { DurableObject } from 'cloudflare:workers';
import {
  canonicalize,
  receiptHash,
  RECEIPT_VERSION,
  sha256,
  signCheckpoint,
  signReceipt,
  type ActionKind,
  type DenyReason,
  type ReceiptBudget,
  type ReceiptPayload,
  type SignedCheckpoint,
  type SignedReceipt,
} from '@temir/receipt';

import type { Env } from './env';
import { hashSecret, makeKey, newAgentId, newKeyId, newReceiptId } from './ids';
import {
  decide,
  DEFAULT_POLICY,
  DEFAULT_ROUTE_CONFIG,
  normalizePolicy,
  type AgentPolicy,
  type RouteConfig,
  type RouteKind,
} from './policy';
import { computeCost, maximumCost, minimumCost } from './pricing';
import { decryptSecret, encryptSecret } from './secrets';
import { getSigner, usingDevSigningKey } from './signing';
import type {
  AgentRecord,
  AgentSummary,
  AuthorizeInput,
  AuthorizeResult,
  Grant,
  KeySummary,
  Overview,
  ReceiptRow,
  ResolvedRoute,
  RouteRecord,
  RouteSummary,
  SettleInput,
  SettleResult,
} from './types';

const HOUR = 3_600_000;
const DAY = 24 * HOUR;
const RESERVATION_TTL = 15 * 60_000;
const DEFAULT_RETENTION_DAYS = 90;

const ROUTE_ID = /^[a-z0-9][a-z0-9-]{0,39}$/;
const AGENT_NAME = /^[A-Za-z0-9][A-Za-z0-9 ._-]{0,47}$/;

export const DENY_MESSAGES: Record<DenyReason, string> = {
  budget_exceeded: 'budget reached for this agent',
  call_cap_exceeded: 'this call could cost more than the per-call cap',
  route_not_allowed: 'this agent may not use this provider',
  tool_not_allowed: 'this agent may not call this tool',
  agent_paused: 'this agent is paused',
  unknown_route: 'no provider route with this name',
};

const utcDay = (ts: number) => new Date(ts).toISOString().slice(0, 10);
const utcMonth = (ts: number) => new Date(ts).toISOString().slice(0, 7);
const startOfUtcDay = (ts: number) => Date.parse(`${utcDay(ts)}T00:00:00.000Z`);
const startOfUtcMonth = (ts: number) => Date.parse(`${utcMonth(ts)}-01T00:00:00.000Z`);
/** The hourly rollup outlives receipts so monthly budgets and charts stay exact. */
const STATS_RETENTION_DAYS = 400;
/** "Last used" on a key is shown to the minute; writing it on every call would double the cost. */
const KEY_TOUCH_INTERVAL = 60_000;

class HttpError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

export type AdminOp =
  | 'overview'
  | 'workspace.get'
  | 'workspace.update'
  | 'agents.list'
  | 'agents.create'
  | 'agents.update'
  | 'agents.archive'
  | 'keys.create'
  | 'keys.revoke'
  | 'routes.list'
  | 'routes.create'
  | 'routes.update'
  | 'routes.delete'
  | 'receipts.list'
  | 'receipts.get'
  | 'receipts.export'
  | 'checkpoint';

type Row = Record<string, SqlStorageValue>;

export class Workspace extends DurableObject<Env> {
  private sql: SqlStorage;
  private reservations = new Map<string, { agent: string; micros: number; at: number }>();
  private head: { seq: number; hash: string | null } | null = null;
  private chainQueue: Promise<unknown> = Promise.resolve();
  /** Today's and this month's spend per agent, loaded from the rollup once and kept in step. */
  private spendCache = new Map<
    string,
    { day: string; dayUsd: number; calls: number; denied: number; monthUsd: number }
  >();
  /** Spend this month before today, for the overview. Recomputed once a day. */
  private monthBase: { day: string; usd: number; calls: number } | null = null;
  private keyTouched = new Map<string, number>();
  /**
   * False until init() runs. A request for a workspace that does not exist must not create
   * tables, or anyone could make us store empty databases by guessing ids.
   */
  private ready: boolean;

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    this.sql = ctx.storage.sql;
    this.ready =
      this.sql.exec("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'meta'").toArray()
        .length > 0;
    if (this.ready) this.migrate();
    // The dashboard pings its live socket. Answering here keeps a hibernated object asleep,
    // so an open dashboard costs no Durable Object time.
    ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair('ping', 'pong'));
  }

  // ───────────────────────────── schema ─────────────────────────────

  private migrate(): void {
    this.sql.exec(`
      CREATE TABLE IF NOT EXISTS meta (k TEXT PRIMARY KEY, v TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS keys (
        id TEXT PRIMARY KEY, kind TEXT NOT NULL, agent_id TEXT, hash TEXT NOT NULL UNIQUE,
        hint TEXT NOT NULL, created_at INTEGER NOT NULL, last_used_at INTEGER, revoked_at INTEGER);
      CREATE TABLE IF NOT EXISTS agents (
        id TEXT PRIMARY KEY, name TEXT NOT NULL, description TEXT NOT NULL DEFAULT '',
        status TEXT NOT NULL DEFAULT 'active', policy TEXT NOT NULL,
        created_at INTEGER NOT NULL, archived_at INTEGER);
      CREATE TABLE IF NOT EXISTS routes (
        id TEXT PRIMARY KEY, kind TEXT NOT NULL, base_url TEXT NOT NULL, auth TEXT,
        auth_header TEXT, config TEXT NOT NULL, created_at INTEGER NOT NULL);
      CREATE TABLE IF NOT EXISTS receipts (
        seq INTEGER PRIMARY KEY, id TEXT NOT NULL UNIQUE, ts INTEGER NOT NULL,
        agent_id TEXT NOT NULL, route TEXT NOT NULL, kind TEXT NOT NULL, decision TEXT NOT NULL,
        reason TEXT, status INTEGER, usd_micros INTEGER NOT NULL, latency_ms INTEGER,
        failover INTEGER NOT NULL DEFAULT 0, model TEXT, tool TEXT, hash TEXT NOT NULL, body TEXT NOT NULL);
      -- Every index is an extra row written per receipt, so receipts keep only the id index
      -- the public receipt page needs. Lists page by seq; retention walks seq from the start.
      DROP INDEX IF EXISTS receipts_ts;
      DROP TABLE IF EXISTS spend;
      -- Hourly rollup per agent and route. Budgets, the dashboard and route health read this
      -- instead of scanning receipts, which keeps row reads flat as traffic grows.
      CREATE TABLE IF NOT EXISTS stats (
        agent_id TEXT NOT NULL, hour INTEGER NOT NULL, route TEXT NOT NULL,
        usd_micros INTEGER NOT NULL DEFAULT 0, calls INTEGER NOT NULL DEFAULT 0,
        denied INTEGER NOT NULL DEFAULT 0, failovers INTEGER NOT NULL DEFAULT 0,
        errors INTEGER NOT NULL DEFAULT 0, last_ts INTEGER NOT NULL,
        PRIMARY KEY (agent_id, hour, route));
      CREATE INDEX IF NOT EXISTS stats_hour ON stats(hour);
    `);
  }

  private meta(key: string): string | null {
    const row = this.sql.exec<{ v: string }>('SELECT v FROM meta WHERE k = ?', key).toArray()[0];
    return row?.v ?? null;
  }

  private setMeta(key: string, value: string): void {
    this.sql.exec(
      'INSERT INTO meta (k, v) VALUES (?, ?) ON CONFLICT(k) DO UPDATE SET v = excluded.v',
      key,
      value,
    );
  }

  // ─────────────────────────── lifecycle ────────────────────────────

  async init(input: { id: string; name: string }): Promise<{ admin_key: string }> {
    if (!this.ready) {
      this.migrate();
      this.ready = true;
    }
    if (this.meta('id')) throw new Error('workspace already exists');
    const name = input.name.trim().slice(0, 60) || 'My workspace';
    this.setMeta('id', input.id);
    this.setMeta('name', name);
    this.setMeta('created_at', String(Date.now()));
    this.setMeta('retention_days', String(DEFAULT_RETENTION_DAYS));
    const admin = makeKey('admin', input.id);
    this.sql.exec(
      'INSERT INTO keys (id, kind, hash, hint, created_at) VALUES (?, ?, ?, ?, ?)',
      newKeyId(),
      'admin',
      await hashSecret(admin.secret),
      admin.hint,
      Date.now(),
    );
    await this.ctx.storage.setAlarm(Date.now() + DAY);
    return { admin_key: admin.key };
  }

  override async alarm(): Promise<void> {
    if (!this.ready) return;
    const now = Date.now();
    const days = Number(this.meta('retention_days') ?? DEFAULT_RETENTION_DAYS);
    // Remember the head, so the chain continues even if retention empties the table.
    const head = this.chainHead();
    if (head.seq > 0) {
      this.setMeta('last_seq', String(head.seq));
      if (head.hash) this.setMeta('last_hash', head.hash);
    }
    // seq grows with time, so the expired receipts are a prefix: find where it ends by walking
    // seq from the start (reads only what is about to be deleted) instead of indexing ts.
    this.sql.exec(
      `DELETE FROM receipts WHERE seq < COALESCE(
         (SELECT seq FROM receipts WHERE ts >= ? ORDER BY seq LIMIT 1),
         (SELECT MAX(seq) + 1 FROM receipts))`,
      now - days * DAY,
    );
    this.sql.exec(
      'DELETE FROM stats WHERE hour < ?',
      Math.floor((now - STATS_RETENTION_DAYS * DAY) / HOUR),
    );
    await this.ctx.storage.setAlarm(now + DAY);
  }

  private async keyFor(secret: string, kind: 'agent' | 'admin'): Promise<Row | null> {
    const hash = await hashSecret(secret);
    const row = this.sql
      .exec('SELECT * FROM keys WHERE hash = ? AND kind = ? AND revoked_at IS NULL', hash, kind)
      .toArray()[0];
    return row ?? null;
  }

  // ─────────────────────────── agents ───────────────────────────────

  private agentRecord(row: Row): AgentRecord {
    return {
      id: String(row.id),
      name: String(row.name),
      description: String(row.description ?? ''),
      status: row.status === 'paused' ? 'paused' : 'active',
      policy: JSON.parse(String(row.policy)) as AgentPolicy,
      created_at: Number(row.created_at),
    };
  }

  private getAgent(id: string): AgentRecord | null {
    const row = this.sql
      .exec('SELECT * FROM agents WHERE id = ? AND archived_at IS NULL', id)
      .toArray()[0];
    return row ? this.agentRecord(row) : null;
  }

  /** Spend comes from the hourly rollup once per agent and day, then stays in memory. */
  private spendFor(
    agentId: string,
    now = Date.now(),
  ): { day: number; month: number; calls: number; denied: number } {
    const today = utcDay(now);
    let cached = this.spendCache.get(agentId);
    if (!cached || cached.day !== today) {
      const day = this.sql
        .exec<{ usd: number | null; calls: number | null; denied: number | null }>(
          'SELECT SUM(usd_micros) AS usd, SUM(calls) AS calls, SUM(denied) AS denied FROM stats WHERE agent_id = ? AND hour >= ?',
          agentId,
          Math.floor(startOfUtcDay(now) / HOUR),
        )
        .one();
      const month = this.sql
        .exec<{ usd: number | null }>(
          'SELECT SUM(usd_micros) AS usd FROM stats WHERE agent_id = ? AND hour >= ?',
          agentId,
          Math.floor(startOfUtcMonth(now) / HOUR),
        )
        .one();
      cached = {
        day: today,
        dayUsd: Number(day.usd ?? 0),
        calls: Number(day.calls ?? 0),
        denied: Number(day.denied ?? 0),
        monthUsd: Number(month.usd ?? 0),
      };
      this.spendCache.set(agentId, cached);
    }
    return {
      day: cached.dayUsd,
      month: cached.monthUsd,
      calls: cached.calls,
      denied: cached.denied,
    };
  }

  /** Keep the cache in step with a receipt that was just written to the rollup. */
  private recordSpend(agentId: string, now: number, usdMicros: number, denied: boolean): void {
    const cached = this.spendCache.get(agentId);
    if (!cached) return;
    if (cached.day !== utcDay(now)) {
      this.spendCache.delete(agentId);
      return;
    }
    cached.dayUsd += usdMicros;
    cached.monthUsd += usdMicros;
    cached.calls += 1;
    if (denied) cached.denied += 1;
  }

  private reservedFor(agentId: string, now = Date.now()): number {
    let total = 0;
    for (const [id, r] of this.reservations) {
      if (now - r.at > RESERVATION_TTL) this.reservations.delete(id);
      else if (r.agent === agentId) total += r.micros;
    }
    return total;
  }

  private agentKeys(agentId: string): KeySummary[] {
    return this.sql
      .exec(
        "SELECT id, hint, created_at, last_used_at FROM keys WHERE agent_id = ? AND kind = 'agent' AND revoked_at IS NULL ORDER BY created_at",
        agentId,
      )
      .toArray()
      .map((row) => ({
        id: String(row.id),
        hint: String(row.hint),
        created_at: Number(row.created_at),
        last_used_at: row.last_used_at === null ? null : Number(row.last_used_at),
      }));
  }

  private agentSummaries(now = Date.now()): AgentSummary[] {
    const rows = this.sql
      .exec('SELECT * FROM agents WHERE archived_at IS NULL ORDER BY created_at')
      .toArray();
    return rows.map((row) => {
      const agent = this.agentRecord(row);
      const spend = this.spendFor(agent.id, now);
      const last = this.sql
        .exec<{ ts: number | null }>(
          'SELECT MAX(last_ts) AS ts FROM stats WHERE agent_id = ? AND hour = (SELECT MAX(hour) FROM stats WHERE agent_id = ?)',
          agent.id,
          agent.id,
        )
        .toArray()[0];
      return {
        ...agent,
        today_usd_micros: spend.day,
        month_usd_micros: spend.month,
        today_calls: spend.calls,
        today_denied: spend.denied,
        last_call_at: last?.ts ? Number(last.ts) : null,
        keys: this.agentKeys(agent.id),
      };
    });
  }

  private async createAgent(input: {
    name?: string;
    description?: string;
    policy?: Partial<AgentPolicy>;
  }) {
    const name = String(input.name ?? '').trim();
    if (!AGENT_NAME.test(name))
      throw new HttpError(400, 'agent name: 1-48 letters, digits, spaces, dots, dashes');
    const taken = this.sql
      .exec('SELECT 1 FROM agents WHERE name = ? AND archived_at IS NULL', name)
      .toArray();
    if (taken.length) throw new HttpError(409, `an agent named ${name} already exists`);
    const policy = normalizePolicy(input.policy, DEFAULT_POLICY);
    const id = newAgentId();
    this.sql.exec(
      'INSERT INTO agents (id, name, description, status, policy, created_at) VALUES (?, ?, ?, ?, ?, ?)',
      id,
      name,
      String(input.description ?? '').slice(0, 200),
      'active',
      JSON.stringify(policy),
      Date.now(),
    );
    const key = await this.createAgentKey(id);
    return { agent: this.getAgent(id), key };
  }

  private async createAgentKey(agentId: string) {
    if (!this.getAgent(agentId)) throw new HttpError(404, 'agent not found');
    const workspace = this.meta('id')!;
    const key = makeKey('agent', workspace);
    const id = newKeyId();
    this.sql.exec(
      'INSERT INTO keys (id, kind, agent_id, hash, hint, created_at) VALUES (?, ?, ?, ?, ?, ?)',
      id,
      'agent',
      agentId,
      await hashSecret(key.secret),
      key.hint,
      Date.now(),
    );
    return { id, key: key.key, hint: key.hint };
  }

  private updateAgent(input: {
    id: string;
    name?: string;
    description?: string;
    status?: 'active' | 'paused';
    policy?: Partial<AgentPolicy>;
  }) {
    const agent = this.getAgent(input.id);
    if (!agent) throw new HttpError(404, 'agent not found');
    const name = input.name === undefined ? agent.name : String(input.name).trim();
    if (!AGENT_NAME.test(name)) throw new HttpError(400, 'invalid agent name');
    const status =
      input.status === 'paused' || input.status === 'active' ? input.status : agent.status;
    let policy: AgentPolicy;
    try {
      policy = normalizePolicy(input.policy, agent.policy);
    } catch (error) {
      throw new HttpError(400, (error as Error).message);
    }
    this.sql.exec(
      'UPDATE agents SET name = ?, description = ?, status = ?, policy = ? WHERE id = ?',
      name,
      input.description === undefined ? agent.description : String(input.description).slice(0, 200),
      status,
      JSON.stringify(policy),
      agent.id,
    );
    return this.getAgent(agent.id);
  }

  // ─────────────────────────── routes ───────────────────────────────

  private routeRecord(row: Row): RouteRecord {
    return {
      id: String(row.id),
      kind: String(row.kind) as RouteKind,
      base_url: String(row.base_url),
      config: {
        ...DEFAULT_ROUTE_CONFIG,
        ...(JSON.parse(String(row.config)) as Partial<RouteConfig>),
      },
      auth_header: row.auth_header === null ? null : String(row.auth_header),
      created_at: Number(row.created_at),
    };
  }

  private getRouteRow(id: string): Row | null {
    return this.sql.exec('SELECT * FROM routes WHERE id = ?', id).toArray()[0] ?? null;
  }

  private async resolveRoute(id: string): Promise<ResolvedRoute | null> {
    const row = this.getRouteRow(id);
    if (!row) return null;
    const record = this.routeRecord(row);
    const resolved: ResolvedRoute = {
      id: record.id,
      kind: record.kind,
      base_url: record.base_url,
      config: record.config,
    };
    if (row.auth && record.auth_header) {
      resolved.auth = {
        header: record.auth_header,
        value: await decryptSecret(String(row.auth), this.env.TEMIR_MASTER_KEY),
      };
    }
    return resolved;
  }

  private validateRouteInput(input: Record<string, unknown>, existing?: RouteRecord) {
    const kind = (input.kind ?? existing?.kind) as RouteKind;
    if (!['openai', 'anthropic', 'mcp', 'http'].includes(kind)) {
      throw new HttpError(400, 'kind must be openai, anthropic, mcp or http');
    }
    const baseUrl = String(input.base_url ?? existing?.base_url ?? '')
      .trim()
      .replace(/\/+$/, '');
    let parsed: URL;
    try {
      parsed = new URL(baseUrl);
    } catch {
      throw new HttpError(400, 'base_url must be an absolute URL');
    }
    if (parsed.protocol !== 'https:' && !['localhost', '127.0.0.1'].includes(parsed.hostname)) {
      throw new HttpError(400, 'base_url must use https');
    }
    const config: RouteConfig = { ...DEFAULT_ROUTE_CONFIG, ...existing?.config };
    const incoming = (input.config ?? {}) as Partial<RouteConfig>;
    if (incoming.label !== undefined) config.label = String(incoming.label).slice(0, 60);
    if (incoming.fallback !== undefined) {
      if (!Array.isArray(incoming.fallback))
        throw new HttpError(400, 'fallback must be a list of route ids');
      config.fallback = incoming.fallback
        .map(String)
        .filter((id) => id !== existing?.id && id !== input.id);
    }
    if (incoming.timeout_ms !== undefined)
      config.timeout_ms = Math.min(
        600_000,
        Math.max(1_000, Number(incoming.timeout_ms) || 120_000),
      );
    if (incoming.per_call_usd_micros !== undefined) {
      config.per_call_usd_micros =
        incoming.per_call_usd_micros === null
          ? null
          : Math.max(0, Math.round(Number(incoming.per_call_usd_micros)));
    }
    if (incoming.tool_prices !== undefined) config.tool_prices = incoming.tool_prices ?? {};
    if (incoming.model_prices !== undefined) config.model_prices = incoming.model_prices ?? {};
    if (incoming.model_map !== undefined) config.model_map = incoming.model_map ?? {};
    return { kind, baseUrl, config };
  }

  private defaultAuthHeader(kind: RouteKind): string {
    return kind === 'anthropic' ? 'x-api-key' : 'authorization';
  }

  private async sealAuth(
    kind: RouteKind,
    input: Record<string, unknown>,
  ): Promise<{ header: string; sealed: string } | null> {
    const secret = typeof input.secret === 'string' ? input.secret.trim() : '';
    if (!secret) return null;
    const header = String(input.auth_header ?? this.defaultAuthHeader(kind)).toLowerCase();
    const value =
      header === 'authorization' && !/^(bearer|basic|token) /i.test(secret)
        ? `Bearer ${secret}`
        : secret;
    return { header, sealed: await encryptSecret(value, this.env.TEMIR_MASTER_KEY) };
  }

  private async createRoute(input: Record<string, unknown>) {
    const id = String(input.id ?? '')
      .trim()
      .toLowerCase();
    if (!ROUTE_ID.test(id))
      throw new HttpError(400, 'route id: lowercase letters, digits and dashes');
    if (this.getRouteRow(id)) throw new HttpError(409, `a route named ${id} already exists`);
    const { kind, baseUrl, config } = this.validateRouteInput({ ...input, id });
    const auth = await this.sealAuth(kind, input);
    this.sql.exec(
      'INSERT INTO routes (id, kind, base_url, auth, auth_header, config, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)',
      id,
      kind,
      baseUrl,
      auth?.sealed ?? null,
      auth?.header ?? null,
      JSON.stringify(config),
      Date.now(),
    );
    return this.routeRecord(this.getRouteRow(id)!);
  }

  private async updateRoute(input: Record<string, unknown>) {
    const row = this.getRouteRow(String(input.id));
    if (!row) throw new HttpError(404, 'route not found');
    const existing = this.routeRecord(row);
    const { kind, baseUrl, config } = this.validateRouteInput(input, existing);
    const auth =
      input.secret === null ? { header: null, sealed: null } : await this.sealAuth(kind, input);
    this.sql.exec(
      'UPDATE routes SET kind = ?, base_url = ?, config = ?, auth = COALESCE(?, auth), auth_header = COALESCE(?, auth_header) WHERE id = ?',
      kind,
      baseUrl,
      JSON.stringify(config),
      auth?.sealed ?? null,
      auth?.header ?? null,
      existing.id,
    );
    if (input.secret === null)
      this.sql.exec('UPDATE routes SET auth = NULL, auth_header = NULL WHERE id = ?', existing.id);
    return this.routeRecord(this.getRouteRow(existing.id)!);
  }

  private routeSummaries(now = Date.now()): RouteSummary[] {
    const since = Math.floor(startOfUtcDay(now) / HOUR);
    const stats = new Map<
      string,
      { calls: number; usd: number; errors: number; failovers: number }
    >();
    for (const row of this.sql
      .exec(
        `SELECT route, SUM(calls) AS calls, SUM(usd_micros) AS usd, SUM(errors) AS errors, SUM(failovers) AS failovers
         FROM stats WHERE hour >= ? GROUP BY route`,
        since,
      )
      .toArray()) {
      stats.set(String(row.route), {
        calls: Number(row.calls),
        usd: Number(row.usd ?? 0),
        errors: Number(row.errors ?? 0),
        failovers: Number(row.failovers ?? 0),
      });
    }
    return this.sql
      .exec('SELECT * FROM routes ORDER BY created_at')
      .toArray()
      .map((row) => {
        const record = this.routeRecord(row);
        const s = stats.get(record.id);
        return {
          ...record,
          today_calls: s?.calls ?? 0,
          today_usd_micros: s?.usd ?? 0,
          today_errors: s?.errors ?? 0,
          today_failovers: s?.failovers ?? 0,
        };
      });
  }

  // ─────────────────────────── proxy path ───────────────────────────

  private async agentForKey(secret: string): Promise<{ agent: AgentRecord; keyId: string } | null> {
    const key = await this.keyFor(secret, 'agent');
    if (!key) return null;
    const agent = this.getAgent(String(key.agent_id));
    if (!agent) return null;
    const now = Date.now();
    const keyId = String(key.id);
    if (now - (this.keyTouched.get(keyId) ?? 0) >= KEY_TOUCH_INTERVAL) {
      this.keyTouched.set(keyId, now);
      this.sql.exec('UPDATE keys SET last_used_at = ? WHERE id = ?', now, keyId);
    }
    return { agent, keyId };
  }

  /** Resolve a route for pass-through traffic that Temir does not meter (MCP handshake, listing). */
  async resolve(
    secret: string,
    routeId: string,
  ): Promise<
    | { ok: false; status: 401 | 403 | 404; error: string }
    | { ok: true; route: ResolvedRoute; agent: { id: string; name: string }; policy: AgentPolicy }
  > {
    if (!this.ready) return { ok: false, status: 401, error: 'invalid or revoked Temir key' };
    const found = await this.agentForKey(secret);
    if (!found) return { ok: false, status: 401, error: 'invalid or revoked Temir key' };
    const route = await this.resolveRoute(routeId);
    if (!route) return { ok: false, status: 404, error: `no provider route named ${routeId}` };
    if (found.agent.policy.routes !== null && !found.agent.policy.routes.includes(routeId)) {
      return { ok: false, status: 403, error: `agent ${found.agent.name} may not use ${routeId}` };
    }
    return {
      ok: true,
      route,
      agent: { id: found.agent.id, name: found.agent.name },
      policy: found.agent.policy,
    };
  }

  async authorize(input: AuthorizeInput): Promise<AuthorizeResult> {
    if (!this.ready) return { ok: false, status: 401, error: 'invalid or revoked Temir key' };
    const found = await this.agentForKey(input.secret);
    if (!found) return { ok: false, status: 401, error: 'invalid or revoked Temir key' };
    const { agent } = found;
    const now = Date.now();
    const routeRow = this.getRouteRow(input.route);
    const route = routeRow ? this.routeRecord(routeRow) : null;
    const kind: ActionKind = !route
      ? 'http'
      : route.kind === 'mcp'
        ? 'tool'
        : route.kind === 'http'
          ? 'http'
          : 'llm';

    const policyDigest = await sha256(canonicalize({ status: agent.status, policy: agent.policy }));
    const base: Grant = {
      id: newReceiptId(),
      agent: { id: agent.id, name: agent.name },
      kind,
      route: input.route,
      method: input.method,
      target: input.target,
      model: input.model,
      tool: input.tool,
      reserved: 0,
      policy_digest: policyDigest,
      request_digest: input.requestDigest,
      started_at: now,
    };

    if (!route) {
      const receipt = await this.appendDeny(base, 'unknown_route', input.issuer);
      return {
        ok: true,
        allow: false,
        reason: 'unknown_route',
        message: DENY_MESSAGES.unknown_route,
        receipt,
      };
    }

    const pricing = {
      kind,
      model: input.model,
      tool: input.tool,
      modelPrices: route.config.model_prices,
      perCallMicros: route.config.per_call_usd_micros,
      toolPrices: route.config.tool_prices,
      requestBytes: input.requestBytes,
      maxOutputTokens: input.maxOutputTokens,
    };
    const minimum = minimumCost(pricing);
    const spend = this.spendFor(agent.id, now);
    const verdict = decide({
      status: agent.status,
      policy: agent.policy,
      route: route.id,
      tool: input.tool,
      budget: {
        day_spent: spend.day,
        month_spent: spend.month,
        reserved: this.reservedFor(agent.id, now),
      },
      minimum,
      maximum: maximumCost(pricing),
    });

    if (!verdict.allow) {
      const receipt = await this.appendDeny(base, verdict.reason, input.issuer);
      return {
        ok: true,
        allow: false,
        reason: verdict.reason,
        message: DENY_MESSAGES[verdict.reason],
        receipt,
      };
    }

    const grant: Grant = { ...base, reserved: minimum };
    this.reservations.set(grant.id, { agent: agent.id, micros: minimum, at: now });

    const chain: ResolvedRoute[] = [];
    for (const id of [route.id, ...route.config.fallback]) {
      if (chain.some((r) => r.id === id)) continue;
      if (agent.policy.routes !== null && !agent.policy.routes.includes(id)) continue;
      const resolved = await this.resolveRoute(id);
      if (resolved && (resolved.kind === route.kind || chain.length === 0)) chain.push(resolved);
    }
    return { ok: true, allow: true, grant, chain, policy: agent.policy };
  }

  async settle(input: SettleInput): Promise<SettleResult> {
    if (!this.ready) throw new Error('workspace not found');
    this.reservations.delete(input.grant.id);
    const served = input.outcome.attempts.at(-1)?.route ?? input.grant.route;
    const routeRow = this.getRouteRow(served) ?? this.getRouteRow(input.grant.route);
    const config = routeRow ? this.routeRecord(routeRow).config : DEFAULT_ROUTE_CONFIG;
    const cost = computeCost({
      kind: input.grant.kind,
      model: input.model ?? input.grant.model,
      tool: input.grant.tool,
      usage: input.usage,
      modelPrices: config.model_prices,
      perCallMicros: config.per_call_usd_micros,
      toolPrices: config.tool_prices,
    });
    // Nothing reached the upstream: do not charge a flat price for it.
    if (input.outcome.attempts.every((a) => a.status === 0)) {
      cost.usd_micros = 0;
      cost.basis = 'none';
    }

    const receipt = await this.append(input.grant, input.issuer, (budget) => ({
      decision: 'allow',
      outcome: input.outcome,
      usage: input.usage,
      cost,
      budget,
      action: {
        kind: input.grant.kind,
        route: input.grant.route,
        method: input.grant.method,
        target: input.grant.target,
        model: input.model ?? input.grant.model,
        tool: input.grant.tool,
      },
      digests: {
        request: input.grant.request_digest,
        response: input.responseDigest,
        policy: input.grant.policy_digest,
      },
    }));

    const agent = this.getAgent(input.grant.agent.id);
    const limit = agent?.policy.daily_usd_micros ?? null;
    const spent = this.spendFor(input.grant.agent.id).day;
    return {
      id: receipt.payload.id,
      usd_micros: cost.usd_micros,
      day_remaining_usd_micros: limit === null ? null : Math.max(0, limit - spent),
    };
  }

  private appendDeny(grant: Grant, reason: DenyReason, issuer: string): Promise<SignedReceipt> {
    return this.append(grant, issuer, (budget) => ({
      decision: 'deny',
      reason,
      cost: { usd_micros: 0, basis: 'none' },
      budget,
      action: {
        kind: grant.kind,
        route: grant.route,
        method: grant.method,
        target: grant.target,
        model: grant.model,
        tool: grant.tool,
      },
      digests: { request: grant.request_digest, policy: grant.policy_digest },
    }));
  }

  /**
   * Append a receipt to the workspace chain. Signing is async, so appends run one at a
   * time through a queue; otherwise two calls could read the same head.
   */
  private append(
    grant: Grant,
    issuer: string,
    build: (
      budget: ReceiptBudget[],
    ) => Pick<
      ReceiptPayload,
      'decision' | 'reason' | 'outcome' | 'usage' | 'cost' | 'budget' | 'action' | 'digests'
    >,
  ): Promise<SignedReceipt> {
    const run = async (): Promise<SignedReceipt> => {
      const now = Date.now();
      const head = this.chainHead();
      const agent = this.getAgent(grant.agent.id);
      const policy = agent?.policy ?? DEFAULT_POLICY;
      const before = this.spendFor(grant.agent.id, now);

      // Build once with a zero cost to learn the cost, then fill in the budget lines.
      const draft = build([]);
      const cost = draft.cost.usd_micros;
      const budget: ReceiptBudget[] = [
        {
          scope: 'day',
          limit_usd_micros: policy.daily_usd_micros,
          spent_before: before.day,
          spent_after: before.day + cost,
        },
        {
          scope: 'month',
          limit_usd_micros: policy.monthly_usd_micros,
          spent_before: before.month,
          spent_after: before.month + cost,
        },
      ];
      const fields = build(budget);
      const payload: ReceiptPayload = {
        v: RECEIPT_VERSION,
        id: grant.id,
        iss: issuer,
        ws: this.meta('id') ?? 'unknown',
        seq: head.seq + 1,
        prev: head.hash,
        issued_at: new Date(now).toISOString(),
        agent: grant.agent,
        ...fields,
      };
      const signed = await signReceipt(
        JSON.parse(JSON.stringify(payload)) as ReceiptPayload,
        await getSigner(this.env.TEMIR_SIGNING_KEY),
      );
      const hash = await receiptHash(signed);

      this.sql.exec(
        `INSERT INTO receipts (seq, id, ts, agent_id, route, kind, decision, reason, status, usd_micros,
          latency_ms, failover, model, tool, hash, body) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        payload.seq,
        payload.id,
        now,
        grant.agent.id,
        grant.route,
        grant.kind,
        payload.decision,
        payload.reason ?? null,
        payload.outcome?.status ?? null,
        cost,
        payload.outcome?.latency_ms ?? null,
        payload.outcome?.failover ? 1 : 0,
        payload.action.model ?? null,
        payload.action.tool ?? null,
        hash,
        JSON.stringify(signed),
      );
      const errored =
        payload.decision === 'allow' && (!payload.outcome || payload.outcome.status >= 400);
      this.sql.exec(
        `INSERT INTO stats (agent_id, hour, route, usd_micros, calls, denied, failovers, errors, last_ts)
         VALUES (?, ?, ?, ?, 1, ?, ?, ?, ?)
         ON CONFLICT(agent_id, hour, route) DO UPDATE SET usd_micros = usd_micros + excluded.usd_micros,
           calls = calls + 1, denied = denied + excluded.denied, failovers = failovers + excluded.failovers,
           errors = errors + excluded.errors, last_ts = MAX(last_ts, excluded.last_ts)`,
        grant.agent.id,
        Math.floor(now / HOUR),
        grant.route,
        cost,
        payload.decision === 'deny' ? 1 : 0,
        payload.outcome?.failover ? 1 : 0,
        errored ? 1 : 0,
        now,
      );
      this.recordSpend(grant.agent.id, now, cost, payload.decision === 'deny');
      this.head = { seq: payload.seq, hash };
      this.broadcast(this.rowFromPayload(payload, now));
      this.maybeAlert(
        grant.agent.id,
        grant.agent.name,
        policy,
        before.day,
        before.day + cost,
        payload.decision,
      );
      return signed;
    };
    const next = this.chainQueue.then(run, run);
    this.chainQueue = next.catch(() => undefined);
    return next;
  }

  private chainHead(): { seq: number; hash: string | null } {
    if (this.head) return this.head;
    const row = this.sql
      .exec<{ seq: number; hash: string }>(
        'SELECT seq, hash FROM receipts ORDER BY seq DESC LIMIT 1',
      )
      .toArray()[0];
    const lastSeq = Number(this.meta('last_seq') ?? 0);
    this.head = row
      ? { seq: Number(row.seq), hash: String(row.hash) }
      : { seq: lastSeq, hash: this.meta('last_hash') };
    return this.head;
  }

  private rowFromPayload(p: ReceiptPayload, ts: number): ReceiptRow {
    return {
      seq: p.seq,
      id: p.id,
      ts,
      agent_id: p.agent.id,
      agent_name: p.agent.name,
      route: p.action.route,
      kind: p.action.kind,
      decision: p.decision,
      reason: p.reason ?? null,
      status: p.outcome?.status ?? null,
      usd_micros: p.cost.usd_micros,
      latency_ms: p.outcome?.latency_ms ?? null,
      failover: p.outcome?.failover ?? false,
      model: p.action.model ?? null,
      tool: p.action.tool ?? null,
    };
  }

  private maybeAlert(
    agentId: string,
    name: string,
    policy: AgentPolicy,
    before: number,
    after: number,
    decision: string,
  ) {
    const url = this.meta('alert_webhook');
    const limit = policy.daily_usd_micros;
    if (!url || !limit) return;
    const crossed =
      [1, 0.8].find((t) => before < limit * t && after >= limit * t) ??
      (decision === 'deny' && before >= limit ? 1 : undefined);
    if (crossed === undefined) return;
    const flag = `alert:${agentId}:${utcDay(Date.now())}:${crossed}`;
    if (this.meta(flag)) return;
    this.setMeta(flag, '1');
    const text =
      crossed === 1
        ? `Temir: ${name} reached its daily budget of $${(limit / 1e6).toFixed(2)}. Further calls are blocked until 00:00 UTC.`
        : `Temir: ${name} has used 80% of its daily budget ($${(after / 1e6).toFixed(2)} of $${(limit / 1e6).toFixed(2)}).`;
    this.ctx.waitUntil(
      fetch(url, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          text,
          agent: name,
          threshold: crossed,
          spent_usd_micros: after,
          limit_usd_micros: limit,
        }),
      }).catch(() => undefined),
    );
  }

  // ─────────────────────────── live feed ────────────────────────────

  override async fetch(request: Request): Promise<Response> {
    const secret = new URL(request.url).searchParams.get('secret') ?? '';
    if (request.headers.get('upgrade') !== 'websocket')
      return new Response('expected websocket', { status: 426 });
    if (!this.ready) return new Response('unauthorized', { status: 401 });
    if (!(await this.keyFor(secret, 'admin'))) return new Response('unauthorized', { status: 401 });
    const pair = new WebSocketPair();
    this.ctx.acceptWebSocket(pair[1]);
    return new Response(null, { status: 101, webSocket: pair[0] });
  }

  override async webSocketMessage(ws: WebSocket, message: string | ArrayBuffer): Promise<void> {
    if (message === 'ping') ws.send('pong');
  }

  override async webSocketClose(ws: WebSocket, code: number): Promise<void> {
    try {
      ws.close(code, 'closing');
    } catch {
      // already closed
    }
  }

  private broadcast(row: ReceiptRow): void {
    const message = JSON.stringify({ type: 'receipt', row });
    for (const ws of this.ctx.getWebSockets()) {
      try {
        ws.send(message);
      } catch {
        // socket went away
      }
    }
  }

  // ─────────────────────────── admin API ────────────────────────────

  async publicReceipt(id: string): Promise<SignedReceipt | null> {
    if (!this.ready) return null;
    const row = this.sql
      .exec<{ body: string }>('SELECT body FROM receipts WHERE id = ?', id)
      .toArray()[0];
    return row ? (JSON.parse(row.body) as SignedReceipt) : null;
  }

  /** Admin API entry point. The body comes back as JSON text so any shape crosses the RPC boundary. */
  async admin(
    secret: string,
    op: AdminOp,
    input: Record<string, unknown> = {},
    issuer = '',
  ): Promise<{ status: number; json: string }> {
    const reply = (status: number, body: unknown) => ({ status, json: JSON.stringify(body) });
    if (!this.ready || !this.meta('id')) return reply(404, { error: 'workspace not found' });
    if (!(await this.keyFor(secret, 'admin'))) return reply(401, { error: 'invalid admin key' });
    try {
      return reply(200, await this.dispatch(op, input, issuer));
    } catch (error) {
      if (error instanceof HttpError) return reply(error.status, { error: error.message });
      throw error;
    }
  }

  private async dispatch(
    op: AdminOp,
    input: Record<string, unknown>,
    issuer: string,
  ): Promise<unknown> {
    switch (op) {
      case 'overview':
        return this.overview();
      case 'workspace.get':
        return this.workspaceInfo();
      case 'workspace.update': {
        if (typeof input.name === 'string' && input.name.trim())
          this.setMeta('name', input.name.trim().slice(0, 60));
        if (input.alert_webhook !== undefined) {
          const url = String(input.alert_webhook ?? '').trim();
          if (url && !/^https:\/\//.test(url))
            throw new HttpError(400, 'webhook must be an https URL');
          this.setMeta('alert_webhook', url);
        }
        if (input.retention_days !== undefined) {
          this.setMeta(
            'retention_days',
            String(
              Math.min(400, Math.max(1, Number(input.retention_days) || DEFAULT_RETENTION_DAYS)),
            ),
          );
        }
        return this.workspaceInfo();
      }
      case 'agents.list':
        return this.agentSummaries();
      case 'agents.create':
        return this.createAgent(input);
      case 'agents.update':
        return this.updateAgent(input as Parameters<Workspace['updateAgent']>[0]);
      case 'agents.archive': {
        const agent = this.getAgent(String(input.id));
        if (!agent) throw new HttpError(404, 'agent not found');
        this.sql.exec('UPDATE agents SET archived_at = ? WHERE id = ?', Date.now(), agent.id);
        this.sql.exec(
          'UPDATE keys SET revoked_at = ? WHERE agent_id = ? AND revoked_at IS NULL',
          Date.now(),
          agent.id,
        );
        return { archived: agent.id };
      }
      case 'keys.create':
        return this.createAgentKey(String(input.agent_id));
      case 'keys.revoke': {
        this.sql.exec(
          "UPDATE keys SET revoked_at = ? WHERE id = ? AND kind = 'agent'",
          Date.now(),
          String(input.id),
        );
        return { revoked: input.id };
      }
      case 'routes.list':
        return this.routeSummaries();
      case 'routes.create':
        return this.createRoute(input);
      case 'routes.update':
        return this.updateRoute(input);
      case 'routes.delete': {
        this.sql.exec('DELETE FROM routes WHERE id = ?', String(input.id));
        return { deleted: input.id };
      }
      case 'receipts.list':
        return this.listReceipts(input);
      case 'receipts.get': {
        const receipt = await this.publicReceipt(String(input.id));
        if (!receipt) throw new HttpError(404, 'receipt not found');
        return receipt;
      }
      case 'receipts.export': {
        const from = Math.max(1, Number(input.from ?? 1));
        const limit = Math.min(5000, Math.max(1, Number(input.limit ?? 5000)));
        return this.sql
          .exec<{ body: string }>(
            'SELECT body FROM receipts WHERE seq >= ? ORDER BY seq LIMIT ?',
            from,
            limit,
          )
          .toArray()
          .map((row) => row.body);
      }
      case 'checkpoint':
        return this.checkpoint(issuer);
    }
  }

  private workspaceInfo() {
    const signerKid = usingDevSigningKey(this.env.TEMIR_SIGNING_KEY) ? 'dev' : 'configured';
    return {
      id: this.meta('id'),
      name: this.meta('name'),
      created_at: Number(this.meta('created_at')),
      alert_webhook: this.meta('alert_webhook') ?? '',
      retention_days: Number(this.meta('retention_days') ?? DEFAULT_RETENTION_DAYS),
      signing: signerKid,
    };
  }

  private listReceipts(input: Record<string, unknown>): {
    rows: ReceiptRow[];
    next: number | null;
  } {
    const where: string[] = [];
    const args: SqlStorageValue[] = [];
    if (input.before) {
      where.push('r.seq < ?');
      args.push(Number(input.before));
    }
    if (input.agent) {
      where.push('r.agent_id = ?');
      args.push(String(input.agent));
    }
    if (input.route) {
      where.push('r.route = ?');
      args.push(String(input.route));
    }
    if (input.decision === 'allow' || input.decision === 'deny') {
      where.push('r.decision = ?');
      args.push(input.decision);
    }
    if (input.since) {
      where.push('r.seq > ?');
      args.push(Number(input.since));
    }
    const limit = Math.min(200, Math.max(1, Number(input.limit ?? 50)));
    const rows = this.sql
      .exec(
        `SELECT r.*, a.name AS agent_name FROM receipts r LEFT JOIN agents a ON a.id = r.agent_id
         ${where.length ? `WHERE ${where.join(' AND ')}` : ''} ORDER BY r.seq DESC LIMIT ?`,
        ...args,
        limit,
      )
      .toArray()
      .map((row) => this.receiptRow(row));
    return { rows, next: rows.length === limit ? rows.at(-1)!.seq : null };
  }

  private receiptRow(row: Row): ReceiptRow {
    return {
      seq: Number(row.seq),
      id: String(row.id),
      ts: Number(row.ts),
      agent_id: String(row.agent_id),
      agent_name: String(row.agent_name ?? row.agent_id),
      route: String(row.route),
      kind: String(row.kind) as ActionKind,
      decision: row.decision === 'deny' ? 'deny' : 'allow',
      reason: (row.reason as DenyReason | null) ?? null,
      status: row.status === null ? null : Number(row.status),
      usd_micros: Number(row.usd_micros),
      latency_ms: row.latency_ms === null ? null : Number(row.latency_ms),
      failover: Number(row.failover) === 1,
      model: row.model === null ? null : String(row.model),
      tool: row.tool === null ? null : String(row.tool),
    };
  }

  private async checkpoint(issuer: string): Promise<SignedCheckpoint> {
    const head = this.chainHead();
    const totals = this.sql
      .exec<{ calls: number; denied: number; usd: number }>(
        "SELECT COUNT(*) AS calls, SUM(CASE WHEN decision = 'deny' THEN 1 ELSE 0 END) AS denied, SUM(usd_micros) AS usd FROM receipts",
      )
      .one();
    return signCheckpoint(
      {
        v: 'temir.checkpoint/1',
        iss: issuer,
        ws: this.meta('id') ?? 'unknown',
        seq: head.seq,
        head: head.hash,
        issued_at: new Date().toISOString(),
        totals: {
          calls: Number(totals.calls ?? 0),
          denied: Number(totals.denied ?? 0),
          usd_micros: Number(totals.usd ?? 0),
        },
      },
      await getSigner(this.env.TEMIR_SIGNING_KEY),
    );
  }

  private async overview(): Promise<Overview> {
    const now = Date.now();
    const dayStart = startOfUtcDay(now);
    const today = utcDay(now);
    const t = this.sql
      .exec<{
        usd: number | null;
        calls: number | null;
        denied: number | null;
        failovers: number | null;
        errors: number | null;
      }>(
        `SELECT SUM(usd_micros) AS usd, SUM(calls) AS calls, SUM(denied) AS denied,
           SUM(failovers) AS failovers, SUM(errors) AS errors FROM stats WHERE hour >= ?`,
        Math.floor(dayStart / HOUR),
      )
      .one();
    // Yesterday up to the same hour, so the comparison is fair in the morning too.
    const y = this.sql
      .exec<{ usd: number | null; calls: number | null }>(
        'SELECT SUM(usd_micros) AS usd, SUM(calls) AS calls FROM stats WHERE hour >= ? AND hour <= ?',
        Math.floor((dayStart - DAY) / HOUR),
        Math.floor(now / HOUR) - 24,
      )
      .one();
    // Earlier days of the month do not change, so sum them once a day.
    if (this.monthBase?.day !== today) {
      const base = this.sql
        .exec<{ usd: number | null; calls: number | null }>(
          'SELECT SUM(usd_micros) AS usd, SUM(calls) AS calls FROM stats WHERE hour >= ? AND hour < ?',
          Math.floor(startOfUtcMonth(now) / HOUR),
          Math.floor(dayStart / HOUR),
        )
        .one();
      this.monthBase = { day: today, usd: Number(base.usd ?? 0), calls: Number(base.calls ?? 0) };
    }
    const m = {
      usd: this.monthBase.usd + Number(t.usd ?? 0),
      calls: this.monthBase.calls + Number(t.calls ?? 0),
    };

    const firstHour = Math.floor(now / HOUR) - 23;
    const hourly = Array.from({ length: 24 }, (_, i) => ({
      hour: (firstHour + i) * HOUR,
      by_agent: {} as Record<string, number>,
      calls: 0,
      denied: 0,
    }));
    for (const row of this.sql
      .exec(
        `SELECT hour AS h, agent_id, SUM(usd_micros) AS usd, SUM(calls) AS calls, SUM(denied) AS denied
         FROM stats WHERE hour >= ? GROUP BY hour, agent_id`,
        firstHour,
      )
      .toArray()) {
      const bucket = hourly[Number(row.h) - firstHour];
      if (!bucket) continue;
      bucket.by_agent[String(row.agent_id)] = Number(row.usd ?? 0);
      bucket.calls += Number(row.calls ?? 0);
      bucket.denied += Number(row.denied ?? 0);
    }

    const signer = await getSigner(this.env.TEMIR_SIGNING_KEY);
    return {
      workspace: {
        id: this.meta('id')!,
        name: this.meta('name') ?? '',
        created_at: Number(this.meta('created_at')),
      },
      now,
      today: {
        usd_micros: Number(t.usd ?? 0),
        calls: Number(t.calls ?? 0),
        denied: Number(t.denied ?? 0),
        failovers: Number(t.failovers ?? 0),
        errors: Number(t.errors ?? 0),
      },
      yesterday: { usd_micros: Number(y.usd ?? 0), calls: Number(y.calls ?? 0) },
      month: { usd_micros: m.usd, calls: m.calls },
      hourly,
      agents: this.agentSummaries(now),
      routes: this.routeSummaries(now),
      recent: this.listReceipts({ limit: 40 }).rows,
      signing: { kid: signer.kid, dev: usingDevSigningKey(this.env.TEMIR_SIGNING_KEY) },
    };
  }
}
