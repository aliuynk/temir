import type {
  ActionKind,
  DenyReason,
  ReceiptOutcome,
  ReceiptUsage,
  SignedReceipt,
} from '@temir/receipt';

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
  requestDigest?: string;
  issuer: string;
}

export type AuthorizeResult =
  | { ok: false; status: 401 | 404; error: string }
  | { ok: true; allow: false; reason: DenyReason; message: string; receipt: SignedReceipt }
  | { ok: true; allow: true; grant: Grant; chain: ResolvedRoute[]; policy: AgentPolicy };

export interface SettleInput {
  grant: Grant;
  outcome: ReceiptOutcome;
  usage?: ReceiptUsage;
  model?: string;
  responseDigest?: string;
  issuer: string;
}

export interface SettleResult {
  id: string;
  usd_micros: number;
  day_remaining_usd_micros: number | null;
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
}
