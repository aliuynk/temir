import type {
  ActionKind,
  DenyReason,
  ReceiptOutcome,
  ReceiptUsage,
  SignedReceipt,
} from 'temir-receipt';

import type { AgentPolicy, RouteConfig, RouteKind } from './policy';

export interface AgentRecord {
  id: string;
  name: string;
  description: string;
  status: 'active' | 'paused';
  policy: AgentPolicy;
  created_at: number;
}

export interface AgentSummary extends AgentRecord {
  today_usd_micros: number;
  month_usd_micros: number;
  today_calls: number;
  today_denied: number;
  last_call_at: number | null;
  keys: KeySummary[];
}

export interface KeySummary {
  id: string;
  hint: string;
  created_at: number;
  last_used_at: number | null;
}

export interface RouteRecord {
  id: string;
  kind: RouteKind;
  base_url: string;
  config: RouteConfig;
  auth_header: string | null;
  created_at: number;
}

export interface RouteSummary extends RouteRecord {
  today_calls: number;
  today_usd_micros: number;
  today_errors: number;
  today_failovers: number;
}

/** What the Worker needs to call a route. Credentials never leave the edge. */
export interface ResolvedRoute {
  id: string;
  kind: RouteKind;
  base_url: string;
  config: RouteConfig;
  auth?: { header: string; value: string };
}

export interface Grant {
  id: string;
  agent: { id: string; name: string };
  kind: ActionKind;
  route: string;
  method: string;
  target: string;
  model?: string;
  tool?: string;
  reserved: number;
  policy_digest: string;
  request_digest?: string;
  started_at: number;
  /** Set on calls to a model Temir sells: billed to the workspace's prepaid credit. */
  managed?: ManagedGrant;
  /**
   * Hard limit only: the most the call can cost, held against the agent's limits while it runs.
   * A model call whose cost cannot be read (no usage, or a stream cut short) is charged this.
   */
  ceiling?: number;
  /** Hard limit only: the output limit Temir set because the request had none. */
  output_cap?: number;
}

export interface ManagedGrant {
  /** Credit held for the call until it settles, micro-dollars. */
  hold: number;
  /** Media only: the priced request. */
  units?: number;
  unit?: 'image' | 'second';
  unit_cost?: number;
  variant?: string;
  /** Text only: the output limit Temir set because the request had none. */
  max_output_tokens?: number;
}

export interface ManagedAuthorizeInput {
  secret: string;
  model: string;
  method: string;
  target: string;
  requestBytes: number;
  /** Text only: the most input tokens the request can be billed for (see inputTokenBound). */
  inputTokens?: number;
  /** Text only: choices asked for (`n`); each can use all of the output limit. */
  choices?: number;
  /** Text only: the output limit Temir sets when the request has none. */
  defaultOutputTokens?: number;
  maxOutputTokens?: number;
  requestDigest?: string;
  issuer: string;
  /** Media only: the quote for the request. */
  quote?: { units: number; unit_cost: number; variant: string };
}

export interface AuthorizeInput {
  secret: string;
  route: string;
  method: string;
  target: string;
  model?: string;
  tool?: string;
  requestBytes: number;
  maxOutputTokens?: number;
  /** The most input tokens the request can be billed for (see inputTokenBound). */
  inputTokens?: number;
  /** Choices asked for (`n`); each can use all of the output limit. */
  choices?: number;
  requestDigest?: string;
  issuer: string;
}

export type AuthorizeResult =
  | { ok: false; status: 401 | 404; error: string }
  | { ok: true; allow: false; reason: DenyReason; message: string; receipt: SignedReceipt }
  | { ok: true; allow: true; grant: Grant; chain: ResolvedRoute[]; policy: AgentPolicy };

export type ManagedAuthorizeResult =
  | { ok: false; status: 401 | 403 | 404 | 429; error: string; type?: string }
  | { ok: true; allow: false; reason: DenyReason; message: string; receipt: SignedReceipt }
  | { ok: true; allow: true; grant: Grant; balance_usd_micros: number };

export interface SettleInput {
  grant: Grant;
  outcome: ReceiptOutcome;
  usage?: ReceiptUsage;
  model?: string;
  responseDigest?: string;
  issuer: string;
  /** Media only: units actually produced. */
  units?: number;
  /** Text only: what the upstream itself charged for the call, micro-dollars. */
  upstreamCostMicros?: number;
  /**
   * The client left before the upstream answered and the upstream may still bill the call in
   * full: charge the hold, the most the call could cost.
   */
  chargeHold?: boolean;
  /** The response stream ended before the upstream finished it (the client left, or it broke). */
  incomplete?: boolean;
}

export interface SettleResult {
  id: string;
  usd_micros: number;
  day_remaining_usd_micros: number | null;
  /** Workspace credit left after a Temir-sold call. */
  balance_usd_micros?: number;
}

export type GenerationStatus = 'processing' | 'succeeded' | 'failed';

/**
 * A parsed JSON object from an upstream. `any` rather than `unknown`, because Durable Object
 * RPC types refuse `unknown` and a recursive JSON type is too deep for them to follow.
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type JsonObject = Record<string, any>;

/** A generation as the API returns it. */
export interface Generation {
  id: string;
  object: 'generation';
  model: string;
  status: GenerationStatus;
  created_at: string;
  completed_at: string | null;
  output: JsonObject | null;
  error: string | null;
  /** What it costs: the quote while processing, the charge once done (0 when it failed). */
  usd: number;
  units: number;
  unit: 'image' | 'second';
  agent: { id: string; name: string };
  receipt_id: string;
  receipt_url: string | null;
}

/** Ledger row kinds. test_* rows come from Dodo's test mode: shown, never spendable. */
export type CreditKind =
  | 'topup'
  | 'refund'
  | 'dispute'
  | 'grant'
  | 'adjust'
  | 'test_topup'
  | 'test_refund'
  | 'test_dispute';

export const isTestCredit = (kind: string) => kind.startsWith('test_');

export interface CreditRow {
  id: string;
  ts: number;
  kind: CreditKind;
  usd_micros: number;
  note: string;
}

export interface Billing {
  balance_usd_micros: number;
  held_usd_micros: number;
  /** Credit from test-mode payments: shown, never spendable. */
  test_usd_micros: number;
  credits: CreditRow[];
  month: { model: string; usd_micros: number; calls: number }[];
  today: { usd_micros: number; calls: number };
  /** Why the workspace's credit is on hold (a disputed payment), or null. */
  frozen: string | null;
}

/** What the hourly check reads from a workspace. */
export type LedgerSummary =
  | { ok: false }
  | {
      ok: true;
      balance_usd_micros: number;
      held_usd_micros: number;
      /** Billed for Temir-sold calls in the stats hours asked for, by upstream. */
      billed: { openrouter: number; fal: number };
      frozen: string | null;
    };

export interface ReceiptRow {
  seq: number;
  id: string;
  ts: number;
  agent_id: string;
  agent_name: string;
  route: string;
  kind: ActionKind;
  decision: 'allow' | 'deny';
  reason: DenyReason | null;
  status: number | null;
  usd_micros: number;
  latency_ms: number | null;
  failover: boolean;
  model: string | null;
  tool: string | null;
}

export interface Overview {
  workspace: { id: string; name: string; created_at: number };
  now: number;
  today: { usd_micros: number; calls: number; denied: number; failovers: number; errors: number };
  yesterday: { usd_micros: number; calls: number };
  month: { usd_micros: number; calls: number };
  hourly: { hour: number; by_agent: Record<string, number>; calls: number; denied: number }[];
  agents: AgentSummary[];
  routes: RouteSummary[];
  recent: ReceiptRow[];
  signing: { kid: string; dev: boolean };
  /** Prepaid credit for the models Temir sells. */
  credit: { balance_usd_micros: number; today_usd_micros: number };
}
