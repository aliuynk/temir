// Shapes returned by the edge API. Kept in step with apps/edge/src/types.ts.
import type { DenyReason, Jwks, SignedCheckpoint, SignedReceipt } from 'temir-receipt';

export type RouteKind = 'openai' | 'anthropic' | 'mcp' | 'http';
export type ActionKind = 'llm' | 'tool' | 'http' | 'generation';

/** The route id of the models Temir sells itself, billed to prepaid credit. */
export const MANAGED_ROUTE = 'temir';

export interface AgentPolicy {
  daily_usd_micros: number | null;
  monthly_usd_micros: number | null;
  per_call_usd_micros: number | null;
  routes: string[] | null;
  tools: string[] | null;
  /** Temir-sold models the agent may use, as globs like `anthropic/*`. null allows all. */
  models?: string[] | null;
  /**
   * No limit can be crossed: each model call holds the most it can cost, and models Temir cannot
   * price are refused. Missing (off) on agents made before it existed.
   */
  hard_limit?: boolean;
}

export interface KeySummary {
  id: string;
  hint: string;
  created_at: number;
  last_used_at: number | null;
}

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

export interface ModelPrice {
  input: number;
  output: number;
  cached_input?: number;
}

export interface RouteConfig {
  label?: string;
  fallback: string[];
  timeout_ms: number;
  per_call_usd_micros: number | null;
  tool_prices: Record<string, number>;
  model_prices: Record<string, ModelPrice>;
  model_map: Record<string, string>;
}

export interface RouteSummary {
  id: string;
  kind: RouteKind;
  base_url: string;
  config: RouteConfig;
  auth_header: string | null;
  created_at: number;
  today_calls: number;
  today_usd_micros: number;
  today_errors: number;
  today_failovers: number;
}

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

// ───────────────────────────── models Temir sells ─────────────────────────────

interface CatalogBase {
  id: string;
  name: string;
  vendor: string;
  summary: string;
  available: boolean;
}

export interface TextCatalogModel extends CatalogBase {
  kind: 'text';
  context: number | null;
  pricing: {
    unit: 'token';
    input_per_million_usd: number;
    output_per_million_usd: number;
    cached_input_per_million_usd: number;
  };
}

export interface MediaCatalogModel extends CatalogBase {
  kind: 'image' | 'video';
  mode: 'sync' | 'queue';
  params: { name: string; values: string; default: string }[];
  pricing: { unit: 'image' | 'second'; variants: { variant: string; usd: number }[] };
}

export type CatalogModel = TextCatalogModel | MediaCatalogModel;

export interface Catalog {
  checked_at: string;
  markup_bps: number;
  base_url: string;
  payments: { enabled: boolean; min_usd: number; max_usd: number };
  models: CatalogModel[];
}

export interface CreditRow {
  id: string;
  ts: number;
  /** test_* rows come from Dodo's test mode: shown, never spendable. */
  kind:
    | 'topup'
    | 'refund'
    | 'dispute'
    | 'grant'
    | 'adjust'
    | 'test_topup'
    | 'test_refund'
    | 'test_dispute';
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
  frozen?: string | null;
  payments: {
    enabled: boolean;
    /** test: payments go to the provider's sandbox and take test cards only. */
    mode?: 'test' | 'live' | null;
    min_usd: number;
    /** Most the next top-up can be, given the workspace's 30-day limit. */
    max_usd: number;
    limit?: {
      window_days: number;
      window_usd: number;
      used_usd: number;
      tier: 'new' | 'established' | 'custom' | 'frozen';
      blocked: string | null;
    };
  };
  upstreams: { openrouter: boolean; fal: boolean };
}

export interface Generation {
  id: string;
  object: 'generation';
  model: string;
  status: 'processing' | 'succeeded' | 'failed';
  created_at: string;
  completed_at: string | null;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  output: Record<string, any> | null;
  error: string | null;
  usd: number;
  units: number;
  unit: 'image' | 'second';
  agent: { id: string; name: string };
  receipt_id: string;
  receipt_url: string | null;
}

export interface WorkspaceInfo {
  id: string;
  name: string;
  created_at: number;
  alert_webhook: string;
  retention_days: number;
  signing: string;
}

export interface ReceiptQuery {
  agent?: string;
  route?: string;
  decision?: 'allow' | 'deny';
  before?: number;
  limit?: number;
}

export interface RouteInput {
  id?: string;
  kind?: RouteKind;
  base_url?: string;
  secret?: string | null;
  auth_header?: string;
  config?: Partial<RouteConfig>;
}

export interface AgentInput {
  name?: string;
  description?: string;
  status?: 'active' | 'paused';
  policy?: Partial<AgentPolicy>;
}

/** Everything the dashboard needs. Implemented by the live API and by the in-browser demo. */
export interface Source {
  mode: 'live' | 'demo';
  issuer: string;
  workspaceId: string;
  overview(): Promise<Overview>;
  receipts(query: ReceiptQuery): Promise<{ rows: ReceiptRow[]; next: number | null }>;
  receipt(id: string): Promise<SignedReceipt>;
  createAgent(
    input: AgentInput,
  ): Promise<{ agent: AgentRecord; key: { id: string; key: string; hint: string } }>;
  updateAgent(id: string, input: AgentInput): Promise<AgentRecord>;
  archiveAgent(id: string): Promise<void>;
  createKey(agentId: string): Promise<{ id: string; key: string; hint: string }>;
  revokeKey(id: string): Promise<void>;
  createRoute(input: RouteInput): Promise<RouteSummary>;
  updateRoute(id: string, input: RouteInput): Promise<RouteSummary>;
  deleteRoute(id: string): Promise<void>;
  workspace(): Promise<WorkspaceInfo>;
  updateWorkspace(
    input: Partial<Pick<WorkspaceInfo, 'name' | 'alert_webhook' | 'retention_days'>>,
  ): Promise<WorkspaceInfo>;
  exportReceipts(): Promise<string>;
  checkpoint(): Promise<SignedCheckpoint>;
  keys(): Promise<Jwks>;
  /** Public catalogue of the models Temir sells, with prices. */
  catalog(): Promise<Catalog>;
  /** Prepaid credit: balance, top-ups and refunds, spend by model. */
  billing(): Promise<Billing>;
  /** Start a card payment; resolves to the payment page to send the browser to. */
  checkout(amountUsd: number): Promise<{ checkout_url: string }>;
  /** Recent image and video generations. */
  generations(): Promise<Generation[]>;
  /** Live receipts as they are signed. Returns an unsubscribe function. */
  subscribe(listener: (row: ReceiptRow) => void): () => void;
}
