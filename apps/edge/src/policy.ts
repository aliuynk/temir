import type { DenyReason } from 'temir-receipt';

import type { ModelPrice } from './pricing';

export type RouteKind = 'openai' | 'anthropic' | 'mcp' | 'http';

export interface AgentPolicy {
  /** Daily limit in micro-dollars (UTC day). null = no limit. */
  daily_usd_micros: number | null;
  /** Monthly limit in micro-dollars (UTC month). null = no limit. */
  monthly_usd_micros: number | null;
  /** Refuse any single call that could cost more than this. null = no cap. */
  per_call_usd_micros: number | null;
  /** Provider routes the agent may use. null = all. */
  routes: string[] | null;
  /** MCP tools the agent may call, as "route:tool" patterns with * wildcards. null = all. */
  tools: string[] | null;
  /**
   * Models the agent may ask for, as patterns with * wildcards (e.g. "anthropic/*",
   * "gpt-5-mini"). null = all. Missing on agents made before this field existed.
   */
  models?: string[] | null;
}

export const DEFAULT_POLICY: AgentPolicy = {
  daily_usd_micros: 5_000_000,
  monthly_usd_micros: null,
  per_call_usd_micros: null,
  routes: null,
  tools: null,
  models: null,
};

export interface RouteConfig {
  label?: string;
  /** Route ids tried in order when this one fails (network error, timeout, 429, 5xx). */
  fallback: string[];
  timeout_ms: number;
  /** Flat price per call, for HTTP APIs and MCP servers. */
  per_call_usd_micros: number | null;
  /** Price per MCP tool call, overrides the flat price. */
  tool_prices: Record<string, number>;
  /** Model prices in USD per 1M tokens, override the built-in table. */
  model_prices: Record<string, ModelPrice>;
  /** Rename models when this route serves a request, e.g. on a fallback provider. */
  model_map: Record<string, string>;
}

export const DEFAULT_ROUTE_CONFIG: RouteConfig = {
  fallback: [],
  timeout_ms: 120_000,
  per_call_usd_micros: null,
  tool_prices: {},
  model_prices: {},
  model_map: {},
};

export function globToRegExp(pattern: string): RegExp {
  const escaped = pattern.replace(/[.+?^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*');
  return new RegExp(`^${escaped}$`);
}

export function toolAllowed(policy: AgentPolicy, route: string, tool: string): boolean {
  if (policy.tools === null) return true;
  const name = `${route}:${tool}`;
  return policy.tools.some((pattern) =>
    globToRegExp(pattern.includes(':') ? pattern : `${route}:${pattern}`).test(name),
  );
}

export function modelAllowed(policy: AgentPolicy, model: string): boolean {
  if (!policy.models) return true;
  const name = model.trim().toLowerCase();
  return policy.models.some((pattern) => globToRegExp(pattern.trim().toLowerCase()).test(name));
}

export function routeAllowed(policy: AgentPolicy, route: string): boolean {
  return policy.routes === null || policy.routes.includes(route);
}

export interface BudgetState {
  day_spent: number;
  month_spent: number;
  /** Cost already reserved by calls that are still in flight. */
  reserved: number;
}

export interface DecisionInput {
  status: 'active' | 'paused';
  policy: AgentPolicy;
  route: string;
  tool?: string;
  model?: string;
  budget: BudgetState;
  /** Least the call will cost. */
  minimum: number;
  /** Most the call can cost, when known. */
  maximum?: number;
}

/** Decide a call. Order matters: the cheapest, clearest reason wins. */
export function decide(
  input: DecisionInput,
): { allow: true } | { allow: false; reason: DenyReason } {
  if (input.status === 'paused') return { allow: false, reason: 'agent_paused' };
  if (!routeAllowed(input.policy, input.route))
    return { allow: false, reason: 'route_not_allowed' };
  if (input.tool !== undefined && !toolAllowed(input.policy, input.route, input.tool)) {
    return { allow: false, reason: 'tool_not_allowed' };
  }
  if (input.model !== undefined && !modelAllowed(input.policy, input.model))
    return { allow: false, reason: 'model_not_allowed' };
  const cap = input.policy.per_call_usd_micros;
  if (cap !== null && (input.maximum ?? input.minimum) > cap)
    return { allow: false, reason: 'call_cap_exceeded' };

  const { daily_usd_micros: day, monthly_usd_micros: month } = input.policy;
  const committed = input.budget.reserved + input.minimum;
  if (day !== null && (input.budget.day_spent >= day || input.budget.day_spent + committed > day)) {
    return { allow: false, reason: 'budget_exceeded' };
  }
  if (
    month !== null &&
    (input.budget.month_spent >= month || input.budget.month_spent + committed > month)
  ) {
    return { allow: false, reason: 'budget_exceeded' };
  }
  return { allow: true };
}

export function normalizePolicy(
  input: Partial<AgentPolicy> | undefined,
  base: AgentPolicy = DEFAULT_POLICY,
): AgentPolicy {
  const money = (value: unknown, fallback: number | null): number | null => {
    if (value === undefined) return fallback;
    if (value === null) return null;
    const n = Number(value);
    if (!Number.isFinite(n) || n < 0)
      throw new Error('budget values must be non-negative micro-dollars');
    return Math.round(n);
  };
  const list = (value: unknown, fallback: string[] | null): string[] | null => {
    if (value === undefined) return fallback;
    if (value === null) return null;
    if (!Array.isArray(value)) throw new Error('expected a list of strings');
    return value
      .map(String)
      .map((s) => s.trim())
      .filter(Boolean);
  };
  return {
    daily_usd_micros: money(input?.daily_usd_micros, base.daily_usd_micros),
    monthly_usd_micros: money(input?.monthly_usd_micros, base.monthly_usd_micros),
    per_call_usd_micros: money(input?.per_call_usd_micros, base.per_call_usd_micros),
    routes: list(input?.routes, base.routes),
    tools: list(input?.tools, base.tools),
    models: list(input?.models, base.models ?? null),
  };
}
