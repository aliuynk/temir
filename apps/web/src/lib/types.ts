// Shapes returned by the edge API. Kept in step with apps/edge/src/types.ts.
import type { DenyReason, Jwks, SignedCheckpoint, SignedReceipt } from '@temir/receipt';

export type RouteKind = 'openai' | 'anthropic' | 'mcp' | 'http';
export type ActionKind = 'llm' | 'tool' | 'http';

export interface AgentPolicy {
  daily_usd_micros: number | null;
  monthly_usd_micros: number | null;
  per_call_usd_micros: number | null;
  routes: string[] | null;
  tools: string[] | null;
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
  /** Live receipts as they are signed. Returns an unsubscribe function. */
  subscribe(listener: (row: ReceiptRow) => void): () => void;
}
