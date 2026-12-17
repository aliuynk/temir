/**
 * A workspace that lives entirely in the browser. It signs real Ed25519 receipts on a
 * real hash chain and applies the same budget and tool rules as the edge, so the demo
 * dashboard, the receipt drawer and the verifier all behave as they do in production.
 */
import {
  createSigner,
  generateSigningJwk,
  receiptHash,
  signCheckpoint,
  signReceipt,
  type DenyReason,
  type Jwks,
  type ReceiptPayload,
  type ReceiptUsage,
  type SignedReceipt,
  type Signer,
} from 'temir-receipt';

import { fetchCatalog } from './api';
import { MODEL_SALES } from './features';
import {
  MANAGED_ROUTE,
  type AgentInput,
  type AgentPolicy,
  type AgentRecord,
  type AgentSummary,
  type Billing,
  type CreditRow,
  type Generation,
  type Overview,
  type ReceiptQuery,
  type ReceiptRow,
  type RouteConfig,
  type RouteInput,
  type RouteKind,
  type RouteSummary,
  type Source,
  type WorkspaceInfo,
} from './types';

export const DEMO_ISSUER = 'https://demo.temir.invalid';
const DEMO_WS = 'wDEMO0000000';
const HOUR = 3_600_000;
const DAY = 24 * HOUR;

const PRICES: Record<string, { input: number; output: number }> = {
  'gpt-5-mini': { input: 0.25, output: 2 },
  'gpt-5-nano': { input: 0.05, output: 0.4 },
  'openai/gpt-5-mini': { input: 0.25, output: 2 },
  'claude-sonnet-5-5': { input: 2, output: 10 },
  'claude-haiku-5-5': { input: 0.1, output: 0.5 },
  // Models Temir sells: list price plus 20%.
  'anthropic/claude-haiku-5.5': { input: 0.12, output: 0.6 },
  'openai/gpt-6-luna': { input: 0.12, output: 0.6 },
};

/** Price per image or second of the image and video models Temir sells, list price plus 20%. */
const UNIT_PRICES: Record<string, { usd_micros: number; unit: 'image' | 'second' }> = {
  'black-forest-labs/flux-schnell': { usd_micros: 3_600, unit: 'image' },
  'google/nano-banana-2': { usd_micros: 96_000, unit: 'image' },
  'kling/kling-3-pro': { usd_micros: 134_400, unit: 'second' },
};

/** Spend on Temir-sold models before the generated 24 hours: all time, and this month by model. */
const MANAGED_BEFORE = 61_250_000;
const MANAGED_MONTH_BEFORE: Record<string, { usd_micros: number; calls: number }> = {
  'google/nano-banana-2': { usd_micros: 25_344_000, calls: 264 },
  'anthropic/claude-haiku-5.5': { usd_micros: 9_812_400, calls: 4_120 },
  'black-forest-labs/flux-schnell': { usd_micros: 6_141_600, calls: 803 },
};

interface DemoRoute {
  id: string;
  kind: RouteKind;
  base_url: string;
  config: RouteConfig;
  auth_header: string | null;
  created_at: number;
}

interface Script {
  weight: number;
  calls: () => {
    route: string;
    model?: string;
    tool?: string;
    target: string;
    input?: number;
    output?: number;
    /** Images or seconds asked for, for the image and video models Temir sells. */
    units?: number;
  }[];
}

const pick = <T>(items: T[]): T => items[Math.floor(Math.random() * items.length)]!;
const rand = (min: number, max: number) => Math.round(min + Math.random() * (max - min));
const utcDay = (ts: number) => new Date(ts).toISOString().slice(0, 10);
const startOfDay = (ts: number) => Date.parse(`${utcDay(ts)}T00:00:00.000Z`);
const config = (c: Partial<RouteConfig> = {}): RouteConfig => ({
  fallback: [],
  timeout_ms: 120_000,
  per_call_usd_micros: null,
  tool_prices: {},
  model_prices: {},
  model_map: {},
  ...c,
});
const randomHex = () =>
  [...crypto.getRandomValues(new Uint8Array(32))]
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
const glob = (pattern: string, flags = '') =>
  new RegExp(`^${pattern.replace(/[.+?^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*')}$`, flags);
const MANAGED: DemoRoute = {
  id: MANAGED_ROUTE,
  kind: 'openai',
  base_url: 'https://temir.ai/v1',
  config: config({ label: 'Temir models' }),
  auth_header: null,
  created_at: 0,
};
const rid = (prefix: string, n = 22) =>
  `${prefix}${[...crypto.getRandomValues(new Uint8Array(n))].map((b) => 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789'[b % 56]).join('')}`;

export class DemoSource implements Source {
  readonly mode = 'demo' as const;
  readonly issuer = DEMO_ISSUER;
  readonly workspaceId = DEMO_WS;

  private signer!: Signer;
  private ready: Promise<void>;
  private name = 'Acme Support (demo)';
  private webhook = 'https://hooks.slack.com/services/T000/B000/demo';
  private agents: AgentRecord[] = [];
  private keysByAgent = new Map<
    string,
    { id: string; hint: string; created_at: number; last_used_at: number | null }[]
  >();
  private routes: DemoRoute[] = [];
  private retention = 90;
  private receiptsList: { row: ReceiptRow; signed: SignedReceipt }[] = [];
  private head: { seq: number; hash: string | null } = { seq: 0, hash: null };
  private monthBefore: Record<string, number> = {};
  private listeners = new Set<(row: ReceiptRow) => void>();
  private timer: ReturnType<typeof setTimeout> | undefined;
  private scripts: Record<string, Script> = {};
  private credits: CreditRow[] = [];
  private generationsList: Generation[] = [];

  constructor() {
    this.ready = this.seed();
  }

  // ───────────────────────────── seed ─────────────────────────────

  private async seed() {
    this.signer = await createSigner(await generateSigningJwk());
    sessionStorage.setItem('temir.demo.jwks', JSON.stringify({ keys: [this.signer.publicJwk] }));
    const now = Date.now();
    const created = now - 40 * DAY;

    this.routes = [
      {
        id: 'openai',
        kind: 'openai',
        base_url: 'https://api.openai.com/v1',
        config: config({ label: 'OpenAI', fallback: ['openrouter'] }),
        auth_header: 'authorization',
        created_at: created,
      },
      {
        id: 'openrouter',
        kind: 'openai',
        base_url: 'https://openrouter.ai/api/v1',
        config: config({
          label: 'OpenRouter (backup)',
          model_map: { 'gpt-5-mini': 'openai/gpt-5-mini' },
        }),
        auth_header: 'authorization',
        created_at: created,
      },
      {
        id: 'anthropic',
        kind: 'anthropic',
        base_url: 'https://api.anthropic.com',
        config: config({ label: 'Anthropic' }),
        auth_header: 'x-api-key',
        created_at: created,
      },
      {
        id: 'stripe',
        kind: 'mcp',
        base_url: 'https://mcp.stripe.com',
        config: config({
          label: 'Stripe MCP',
          per_call_usd_micros: 500,
          tool_prices: { create_refund: 20_000 },
        }),
        auth_header: 'authorization',
        created_at: created,
      },
      {
        id: 'github',
        kind: 'mcp',
        base_url: 'https://api.githubcopilot.com/mcp',
        config: config({ label: 'GitHub MCP', per_call_usd_micros: 200 }),
        auth_header: 'authorization',
        created_at: created,
      },
      {
        id: 'search',
        kind: 'http',
        base_url: 'https://api.search.brave.com/res/v1',
        config: config({ label: 'Brave Search API', per_call_usd_micros: 5_000 }),
        auth_header: 'x-subscription-token',
        created_at: created,
      },
    ];

    const agent = (
      id: string,
      name: string,
      description: string,
      policy: Partial<AgentPolicy>,
      status: 'active' | 'paused' = 'active',
    ): AgentRecord => ({
      id,
      name,
      description,
      status,
      created_at: created + rand(0, 10) * DAY,
      policy: {
        daily_usd_micros: null,
        monthly_usd_micros: null,
        per_call_usd_micros: null,
        routes: null,
        tools: null,
        hard_limit: true,
        ...policy,
      },
    });
    this.agents = [
      agent('agt_support', 'support-bot', 'Answers customer tickets, files GitHub issues', {
        daily_usd_micros: 5_000_000,
        routes: ['openai', 'openrouter', 'github'],
        tools: ['github:get_*', 'github:list_*', 'github:create_issue'],
      }),
      agent('agt_research', 'research-agent', 'Deep research reports for the sales team', {
        daily_usd_micros: 25_000_000,
        monthly_usd_micros: 400_000_000,
      }),
      agent('agt_billing', 'billing-ops', 'Refunds and billing questions', {
        daily_usd_micros: 10_000_000,
        per_call_usd_micros: 1_000_000,
        routes: ['openai', 'openrouter', 'stripe'],
        tools: ['stripe:list_*', 'stripe:retrieve_*', 'stripe:create_refund'],
      }),
      agent('agt_etl', 'nightly-etl', 'Classifies yesterday’s tickets in bulk', {
        daily_usd_micros: 3_000_000,
        monthly_usd_micros: 60_000_000,
        routes: ['openai', 'openrouter'],
      }),
      agent(
        'agt_studio',
        'content-studio',
        'Product copy and images on Temir’s own models, paid from credit',
        {
          daily_usd_micros: 8_000_000,
          routes: [MANAGED_ROUTE],
          tools: [],
          models: ['anthropic/claude-haiku-5.5', 'black-forest-labs/*', 'google/nano-banana-2'],
        },
      ),
      agent(
        'agt_sales',
        'sales-copilot',
        'Drafts outbound emails. Paused after a loop on Tuesday.',
        { daily_usd_micros: 2_000_000 },
        'paused',
      ),
    ];
    for (const a of this.agents) {
      this.keysByAgent.set(a.id, [
        {
          id: rid('key_', 12),
          hint: `tmr_…${rid('', 4)}`,
          created_at: a.created_at,
          last_used_at: null,
        },
      ]);
    }
    this.monthBefore = {
      agt_support: 61_400_000,
      agt_research: 212_900_000,
      agt_billing: 38_200_000,
      agt_etl: 31_700_000,
      agt_studio: 41_298_000,
      agt_sales: 9_800_000,
    };
    this.credits = [
      {
        id: 'pay_demo_2',
        ts: now - 9 * DAY,
        kind: 'topup',
        usd_micros: 100_000_000,
        note: 'Card payment',
      },
      {
        id: 'pay_demo_1',
        ts: created + 3 * DAY,
        kind: 'topup',
        usd_micros: 50_000_000,
        note: 'Card payment',
      },
    ];

    this.scripts = {
      agt_support: {
        weight: 34,
        calls: () => {
          const calls: ReturnType<Script['calls']> = [
            {
              route: 'openai',
              model: 'gpt-5-mini',
              target: '/chat/completions',
              input: rand(1800, 6000),
              output: rand(250, 1400),
            },
          ];
          if (Math.random() < 0.35)
            calls.push({
              route: 'github',
              tool: pick(['get_issue', 'list_issues', 'create_issue']),
              target: 'tools/call',
            });
          if (Math.random() < 0.05)
            calls.push({ route: 'github', tool: 'delete_repository', target: 'tools/call' });
          return calls;
        },
      },
      agt_research: {
        weight: 22,
        calls: () => [
          Math.random() < 0.45
            ? { route: 'search', target: '/web/search' }
            : {
                route: 'anthropic',
                model: 'claude-sonnet-5-5',
                target: '/v1/messages',
                input: rand(6000, 24000),
                output: rand(600, 2600),
              },
        ],
      },
      agt_billing: {
        weight: 16,
        calls: () => {
          const r = Math.random();
          if (r < 0.4)
            return [
              {
                route: 'openai',
                model: 'gpt-5-mini',
                target: '/chat/completions',
                input: rand(1200, 3000),
                output: rand(150, 600),
              },
            ];
          if (r < 0.75)
            return [
              {
                route: 'stripe',
                tool: pick(['list_charges', 'retrieve_customer', 'list_invoices']),
                target: 'tools/call',
              },
            ];
          if (r < 0.93) return [{ route: 'stripe', tool: 'create_refund', target: 'tools/call' }];
          return [{ route: 'stripe', tool: 'delete_customer', target: 'tools/call' }];
        },
      },
      agt_etl: {
        weight: 10,
        calls: () => [
          {
            route: 'openai',
            model: 'gpt-5-nano',
            target: '/chat/completions',
            input: rand(8000, 30000),
            output: rand(200, 900),
          },
        ],
      },
      agt_studio: {
        weight: 12,
        calls: () => {
          const r = Math.random();
          if (r < 0.55)
            return [
              {
                route: MANAGED_ROUTE,
                model: 'anthropic/claude-haiku-5.5',
                target: '/v1/chat/completions',
                input: rand(900, 4000),
                output: rand(200, 900),
              },
            ];
          if (r < 0.85)
            return [
              {
                route: MANAGED_ROUTE,
                model: 'black-forest-labs/flux-schnell',
                target: '/v1/generations',
                units: rand(1, 4),
              },
            ];
          if (r < 0.97)
            return [
              {
                route: MANAGED_ROUTE,
                model: 'google/nano-banana-2',
                target: '/v1/generations',
                units: 1,
              },
            ];
          // Not on the agent's model list: blocked before it costs anything.
          return [
            {
              route: MANAGED_ROUTE,
              model: 'kling/kling-3-pro',
              target: '/v1/generations',
              units: 8,
            },
          ];
        },
      },
      agt_sales: {
        weight: 3,
        calls: () => [
          {
            route: 'anthropic',
            model: 'claude-haiku-5-5',
            target: '/v1/messages',
            input: rand(2000, 4000),
            output: rand(300, 900),
          },
        ],
      },
    };

    // Without model sales the demo shows only providers a workspace brings itself.
    if (!MODEL_SALES) {
      this.agents = this.agents.filter((a) => !a.policy.routes?.includes(MANAGED_ROUTE));
      delete this.scripts.agt_studio;
      delete this.monthBefore.agt_studio;
      this.credits = [];
    }

    // History: the last 24 hours, shaped like a working day plus a night batch.
    const firstHour = Math.floor(now / HOUR) - 23;
    const events: { ts: number; agent: string }[] = [];
    for (let h = 0; h < 24; h++) {
      const hourStart = (firstHour + h) * HOUR;
      const utcHour = new Date(hourStart).getUTCHours();
      const business = utcHour >= 7 && utcHour <= 19 ? 1 : 0.25;
      const plan: Record<string, number> = {
        agt_support: Math.round(rand(5, 9) * business),
        agt_research: Math.round(rand(2, 5) * business),
        agt_billing: Math.round(rand(2, 4) * business),
        agt_etl: utcHour >= 1 && utcHour <= 4 ? rand(14, 22) : 0,
        agt_studio: Math.round(rand(1, 3) * business),
        agt_sales: utcHour === 9 && h < 20 ? 2 : 0,
      };
      for (const [id, n] of Object.entries(plan)) {
        for (let i = 0; i < n; i++) {
          const ts = Math.min(now - 5_000, hourStart + rand(0, HOUR - 1));
          events.push({ ts, agent: id });
        }
      }
    }
    events.sort((a, b) => a.ts - b.ts);
    for (const event of events) await this.run(event.agent, event.ts, false);
    // Show the agents near the edge of their budgets when the demo opens.
    this.nudgeSupportBudget();
  }

  private nudgeSupportBudget() {
    const support = this.agents.find((a) => a.id === 'agt_support')!;
    const spent = this.spend('agt_support', Date.now()).day;
    support.policy.daily_usd_micros = Math.max(
      1_000_000,
      Math.ceil((spent + 220_000) / 250_000) * 250_000,
    );
  }

  // ───────────────────────────── engine ─────────────────────────────

  private spend(agentId: string, now: number) {
    const dayStart = startOfDay(now);
    const monthStart = Date.parse(`${new Date(now).toISOString().slice(0, 7)}-01T00:00:00.000Z`);
    let day = 0;
    let month = this.monthBefore[agentId] ?? 0;
    let calls = 0;
    let denied = 0;
    let last: number | null = null;
    for (const { row } of this.receiptsList) {
      if (row.agent_id !== agentId) continue;
      if (row.ts >= dayStart) {
        day += row.usd_micros;
        calls += 1;
        if (row.decision === 'deny') denied += 1;
      }
      if (row.ts >= monthStart) month += row.usd_micros;
      last = row.ts;
    }
    return { day, month, calls, denied, last };
  }

  private price(model: string | undefined, usage: ReceiptUsage) {
    const p = model ? PRICES[model] : undefined;
    if (!p) return 0;
    return Math.round((usage.input_tokens ?? 0) * p.input + (usage.output_tokens ?? 0) * p.output);
  }

  private toolAllowed(policy: AgentPolicy, route: string, tool: string) {
    if (policy.tools === null) return true;
    return policy.tools.some((pattern) =>
      glob(pattern.includes(':') ? pattern : `${route}:${pattern}`).test(`${route}:${tool}`),
    );
  }

  private modelAllowed(policy: AgentPolicy, model: string) {
    if (!policy.models) return true;
    return policy.models.some((pattern) => glob(pattern, 'i').test(model));
  }

  /** Credit left for Temir-sold models: top-ups minus everything they have cost. */
  private balance() {
    const credited = this.credits.reduce((n, c) => n + c.usd_micros, 0);
    const spent = this.receiptsList.reduce(
      (n, { row }) => (row.route === MANAGED_ROUTE ? n + row.usd_micros : n),
      MANAGED_BEFORE,
    );
    return credited - spent;
  }

  private async run(agentId: string, ts: number, live: boolean) {
    const agent = this.agents.find((a) => a.id === agentId);
    if (!agent) return;
    for (const call of this.scripts[agentId]?.calls() ?? []) {
      const managed = call.route === MANAGED_ROUTE;
      const route = managed ? MANAGED : this.routes.find((r) => r.id === call.route);
      if (!route) continue;
      const unit = call.units !== undefined ? UNIT_PRICES[call.model ?? ''] : undefined;
      const kind = unit
        ? 'generation'
        : route.kind === 'mcp'
          ? 'tool'
          : route.kind === 'http'
            ? 'http'
            : 'llm';
      const usage: ReceiptUsage | undefined =
        kind === 'llm'
          ? { input_tokens: call.input, output_tokens: call.output }
          : unit
            ? { units: call.units, unit: unit.unit }
            : undefined;
      const cost =
        kind === 'llm'
          ? this.price(call.model, usage!)
          : unit
            ? unit.usd_micros * (call.units ?? 0)
            : ((call.tool ? route.config.tool_prices[call.tool] : undefined) ??
              route.config.per_call_usd_micros ??
              0);
      const spend = this.spend(agentId, ts);
      const minimum =
        kind === 'llm'
          ? Math.round((call.input ?? 0) * (PRICES[call.model ?? '']?.input ?? 0))
          : cost;

      let reason: DenyReason | undefined;
      if (agent.status === 'paused') reason = 'agent_paused';
      else if (agent.policy.routes && !agent.policy.routes.includes(route.id))
        reason = 'route_not_allowed';
      else if (managed && call.model && !this.modelAllowed(agent.policy, call.model))
        reason = 'model_not_allowed';
      else if (call.tool && !this.toolAllowed(agent.policy, route.id, call.tool))
        reason = 'tool_not_allowed';
      else if (agent.policy.per_call_usd_micros !== null && cost > agent.policy.per_call_usd_micros)
        reason = 'call_cap_exceeded';
      else if (
        agent.policy.daily_usd_micros !== null &&
        spend.day + minimum > agent.policy.daily_usd_micros
      )
        reason = 'budget_exceeded';
      else if (
        agent.policy.monthly_usd_micros !== null &&
        spend.month + minimum > agent.policy.monthly_usd_micros
      )
        reason = 'budget_exceeded';
      else if (managed && this.balance() < minimum) reason = 'insufficient_credit';

      const failover = !reason && route.id === 'openai' && Math.random() < 0.06;
      const latency =
        kind === 'generation' ? rand(900, 4200) : kind === 'llm' ? rand(380, 2600) : rand(60, 420);
      const attempts = failover
        ? [
            { route: 'openai', status: pick([503, 429, 500]), ms: rand(40, 900) },
            { route: 'openrouter', status: 200, ms: latency },
          ]
        : [{ route: route.id, status: 200, ms: latency }];
      const charged = reason ? 0 : cost;
      const policy = agent.policy;
      const payload: ReceiptPayload = {
        v: 'temir.receipt/2',
        id: rid('rcpt_'),
        iss: DEMO_ISSUER,
        ws: DEMO_WS,
        seq: this.head.seq + 1,
        prev: this.head.hash,
        issued_at: new Date(ts).toISOString(),
        agent: { id: agent.id, name: agent.name },
        action: {
          kind,
          route: route.id,
          method: 'POST',
          target: call.target,
          ...(call.model
            ? {
                model: failover
                  ? (route.config.model_map[call.model] ?? `openai/${call.model}`)
                  : call.model,
              }
            : {}),
          ...(call.tool ? { tool: call.tool } : {}),
        },
        decision: reason ? 'deny' : 'allow',
        ...(reason ? { reason } : {}),
        ...(reason
          ? {}
          : {
              outcome: {
                status: 200,
                ok: true,
                latency_ms: attempts.reduce((n, a) => n + a.ms, 0),
                attempts,
                failover,
              },
            }),
        ...(usage && !reason ? { usage } : {}),
        cost: {
          usd_micros: charged,
          basis: reason ? 'none' : kind === 'llm' ? 'tokens' : unit ? 'units' : 'per_call',
        },
        budget: [
          {
            scope: 'day',
            limit_usd_micros: policy.daily_usd_micros,
            spent_before: spend.day,
            spent_after: spend.day + charged,
          },
          {
            scope: 'month',
            limit_usd_micros: policy.monthly_usd_micros,
            spent_before: spend.month,
            spent_after: spend.month + charged,
          },
        ],
        digests: {
          request: `sha256:${randomHex()}`,
          ...(reason ? {} : { response: `sha256:${randomHex()}` }),
          policy: `sha256:${randomHex()}`,
        },
      };
      const signed = await signReceipt(payload, this.signer);
      this.head = { seq: payload.seq, hash: await receiptHash(signed) };
      const row: ReceiptRow = {
        seq: payload.seq,
        id: payload.id,
        ts,
        agent_id: agent.id,
        agent_name: agent.name,
        route: route.id,
        kind,
        decision: payload.decision,
        reason: reason ?? null,
        status: reason ? null : 200,
        usd_micros: charged,
        latency_ms: payload.outcome?.latency_ms ?? null,
        failover,
        model: payload.action.model ?? null,
        tool: call.tool ?? null,
      };
      this.receiptsList.push({ row, signed });
      if (unit && !reason)
        this.generationsList.push({
          id: rid('gen_', 16),
          object: 'generation',
          model: call.model!,
          status: 'succeeded',
          created_at: new Date(ts).toISOString(),
          completed_at: new Date(ts + latency).toISOString(),
          output: null,
          error: null,
          usd: charged / 1e6,
          units: call.units ?? 0,
          unit: unit.unit,
          agent: { id: agent.id, name: agent.name },
          receipt_id: payload.id,
          receipt_url: null,
        });
      const keys = this.keysByAgent.get(agent.id);
      if (keys?.[0]) keys[0].last_used_at = ts;
      if (live) for (const listener of this.listeners) listener(row);
    }
  }

  private schedule() {
    this.timer = setTimeout(
      async () => {
        const total = Object.values(this.scripts).reduce((n, s) => n + s.weight, 0);
        let roll = Math.random() * total;
        let chosen = 'agt_support';
        for (const [id, s] of Object.entries(this.scripts)) {
          roll -= s.weight;
          if (roll <= 0) {
            chosen = id;
            break;
          }
        }
        await this.run(chosen, Date.now(), true);
        if (this.listeners.size) this.schedule();
      },
      rand(900, 2200),
    );
  }

  // ───────────────────────────── Source ─────────────────────────────

  private summaries(now: number): AgentSummary[] {
    return this.agents.map((a) => {
      const s = this.spend(a.id, now);
      return {
        ...a,
        policy: { ...a.policy },
        today_usd_micros: s.day,
        month_usd_micros: s.month,
        today_calls: s.calls,
        today_denied: s.denied,
        last_call_at: s.last,
        keys: [...(this.keysByAgent.get(a.id) ?? [])],
      };
    });
  }

  private routeSummaries(now: number): RouteSummary[] {
    const dayStart = startOfDay(now);
    return this.routes.map((r) => {
      const rows = this.receiptsList
        .filter(({ row }) => row.route === r.id && row.ts >= dayStart)
        .map((x) => x.row);
      return {
        ...r,
        config: { ...r.config },
        today_calls: rows.length,
        today_usd_micros: rows.reduce((n, x) => n + x.usd_micros, 0),
        today_errors: 0,
        today_failovers: rows.filter((x) => x.failover).length,
      };
    });
  }

  async overview(): Promise<Overview> {
    await this.ready;
    const now = Date.now();
    const dayStart = startOfDay(now);
    const today = this.receiptsList.filter(({ row }) => row.ts >= dayStart).map((x) => x.row);
    const firstHour = Math.floor(now / HOUR) - 23;
    const hourly = Array.from({ length: 24 }, (_, i) => ({
      hour: (firstHour + i) * HOUR,
      by_agent: {} as Record<string, number>,
      calls: 0,
      denied: 0,
    }));
    for (const { row } of this.receiptsList) {
      const bucket = hourly[Math.floor(row.ts / HOUR) - firstHour];
      if (!bucket) continue;
      bucket.by_agent[row.agent_id] = (bucket.by_agent[row.agent_id] ?? 0) + row.usd_micros;
      bucket.calls += 1;
      if (row.decision === 'deny') bucket.denied += 1;
    }
    const agents = this.summaries(now);
    return {
      workspace: { id: DEMO_WS, name: this.name, created_at: now - 40 * DAY },
      now,
      today: {
        usd_micros: today.reduce((n, r) => n + r.usd_micros, 0),
        calls: today.length,
        denied: today.filter((r) => r.decision === 'deny').length,
        failovers: today.filter((r) => r.failover).length,
        errors: 0,
      },
      // The generated history is only 24 hours long, so "this time yesterday" is simulated.
      yesterday: {
        usd_micros: Math.round(today.reduce((n, r) => n + r.usd_micros, 0) * 0.86),
        calls: Math.round(today.length * 0.9),
      },
      month: {
        usd_micros: agents.reduce((n, a) => n + a.month_usd_micros, 0),
        calls: this.receiptsList.length + 9_412,
      },
      hourly,
      agents,
      routes: this.routeSummaries(now),
      recent: [...this.receiptsList]
        .slice(-40)
        .reverse()
        .map((x) => x.row),
      signing: { kid: this.signer.kid, dev: false },
      credit: {
        balance_usd_micros: this.balance(),
        today_usd_micros: today
          .filter((r) => r.route === MANAGED_ROUTE)
          .reduce((n, r) => n + r.usd_micros, 0),
      },
    };
  }

  async receipts(query: ReceiptQuery) {
    await this.ready;
    const limit = query.limit ?? 50;
    const rows = [...this.receiptsList]
      .reverse()
      .map((x) => x.row)
      .filter(
        (r) =>
          (!query.before || r.seq < query.before) &&
          (!query.agent || r.agent_id === query.agent) &&
          (!query.route || r.route === query.route) &&
          (!query.decision || r.decision === query.decision),
      )
      .slice(0, limit);
    return { rows, next: rows.length === limit ? rows.at(-1)!.seq : null };
  }

  async receipt(id: string) {
    await this.ready;
    const found = this.receiptsList.find((x) => x.row.id === id);
    if (!found) throw new Error('receipt not found');
    return found.signed;
  }

  async createAgent(input: AgentInput) {
    await this.ready;
    const record: AgentRecord = {
      id: rid('agt_', 12),
      name: input.name?.trim() || 'new-agent',
      description: input.description ?? '',
      status: 'active',
      created_at: Date.now(),
      policy: {
        daily_usd_micros: 5_000_000,
        monthly_usd_micros: null,
        per_call_usd_micros: null,
        routes: null,
        tools: null,
        hard_limit: true,
        ...input.policy,
      },
    };
    this.agents.push(record);
    const key = { id: rid('key_', 12), key: `tmr_${DEMO_WS}_${rid('', 32)}`, hint: '' };
    key.hint = `tmr_…${key.key.slice(-4)}`;
    this.keysByAgent.set(record.id, [
      { id: key.id, hint: key.hint, created_at: Date.now(), last_used_at: null },
    ]);
    return { agent: record, key };
  }

  async updateAgent(id: string, input: AgentInput) {
    const agent = this.agents.find((a) => a.id === id);
    if (!agent) throw new Error('agent not found');
    if (input.name) agent.name = input.name;
    if (input.description !== undefined) agent.description = input.description;
    if (input.status) agent.status = input.status;
    if (input.policy) agent.policy = { ...agent.policy, ...input.policy };
    return { ...agent };
  }

  async archiveAgent(id: string) {
    this.agents = this.agents.filter((a) => a.id !== id);
  }

  async createKey(agentId: string) {
    const key = { id: rid('key_', 12), key: `tmr_${DEMO_WS}_${rid('', 32)}`, hint: '' };
    key.hint = `tmr_…${key.key.slice(-4)}`;
    this.keysByAgent
      .get(agentId)
      ?.push({ id: key.id, hint: key.hint, created_at: Date.now(), last_used_at: null });
    return key;
  }

  async revokeKey(id: string) {
    for (const [agent, keys] of this.keysByAgent)
      this.keysByAgent.set(
        agent,
        keys.filter((k) => k.id !== id),
      );
  }

  async createRoute(input: RouteInput) {
    const route: DemoRoute = {
      id: input.id ?? rid('route-', 4).toLowerCase(),
      kind: input.kind ?? 'http',
      base_url: input.base_url ?? 'https://example.com',
      config: config(input.config),
      auth_header: input.secret
        ? input.kind === 'anthropic'
          ? 'x-api-key'
          : 'authorization'
        : null,
      created_at: Date.now(),
    };
    this.routes.push(route);
    return this.routeSummaries(Date.now()).find((r) => r.id === route.id)!;
  }

  async updateRoute(id: string, input: RouteInput) {
    const route = this.routes.find((r) => r.id === id);
    if (!route) throw new Error('route not found');
    if (input.base_url) route.base_url = input.base_url;
    if (input.kind) route.kind = input.kind;
    if (input.config) route.config = { ...route.config, ...input.config };
    if (input.secret)
      route.auth_header = route.kind === 'anthropic' ? 'x-api-key' : 'authorization';
    return this.routeSummaries(Date.now()).find((r) => r.id === id)!;
  }

  async deleteRoute(id: string) {
    this.routes = this.routes.filter((r) => r.id !== id);
  }

  async workspace(): Promise<WorkspaceInfo> {
    await this.ready;
    return {
      id: DEMO_WS,
      name: this.name,
      created_at: Date.now() - 40 * DAY,
      alert_webhook: this.webhook,
      retention_days: this.retention,
      signing: this.signer.kid,
    };
  }

  async updateWorkspace(input: Partial<WorkspaceInfo>) {
    if (input.name) this.name = input.name;
    if (input.alert_webhook !== undefined) this.webhook = input.alert_webhook;
    if (input.retention_days !== undefined)
      this.retention = Math.min(400, Math.max(1, Number(input.retention_days) || 90));
    return this.workspace();
  }

  async exportReceipts() {
    await this.ready;
    return this.receiptsList.map((x) => JSON.stringify(x.signed)).join('\n');
  }

  async checkpoint() {
    await this.ready;
    const rows = this.receiptsList.map((x) => x.row);
    return signCheckpoint(
      {
        v: 'temir.checkpoint/1',
        iss: DEMO_ISSUER,
        ws: DEMO_WS,
        seq: this.head.seq,
        head: this.head.hash,
        issued_at: new Date().toISOString(),
        totals: {
          calls: rows.length,
          denied: rows.filter((r) => r.decision === 'deny').length,
          usd_micros: rows.reduce((n, r) => n + r.usd_micros, 0),
        },
      },
      this.signer,
    );
  }

  async keys(): Promise<Jwks> {
    await this.ready;
    return { keys: [this.signer.publicJwk] };
  }

  catalog() {
    return fetchCatalog();
  }

  async billing(): Promise<Billing> {
    await this.ready;
    const now = Date.now();
    const dayStart = startOfDay(now);
    const monthStart = Date.parse(`${new Date(now).toISOString().slice(0, 7)}-01T00:00:00.000Z`);
    const month = new Map(
      Object.entries(MANAGED_MONTH_BEFORE).map(([model, v]) => [model, { ...v }]),
    );
    let todayUsd = 0;
    let todayCalls = 0;
    for (const { row } of this.receiptsList) {
      if (row.route !== MANAGED_ROUTE || row.decision === 'deny' || !row.model) continue;
      if (row.ts >= monthStart) {
        const m = month.get(row.model) ?? { usd_micros: 0, calls: 0 };
        m.usd_micros += row.usd_micros;
        m.calls += 1;
        month.set(row.model, m);
      }
      if (row.ts >= dayStart) {
        todayUsd += row.usd_micros;
        todayCalls += 1;
      }
    }
    return {
      balance_usd_micros: this.balance(),
      held_usd_micros: 0,
      test_usd_micros: 0,
      credits: [...this.credits].sort((a, b) => b.ts - a.ts),
      month: [...month]
        .map(([model, v]) => ({ model, ...v }))
        .sort((a, b) => b.usd_micros - a.usd_micros),
      today: { usd_micros: todayUsd, calls: todayCalls },
      frozen: null,
      payments: {
        enabled: true,
        mode: null,
        min_usd: 10,
        max_usd: 200,
        limit: { window_days: 30, window_usd: 200, used_usd: 0, tier: 'new', blocked: null },
      },
      upstreams: { openrouter: true, fal: true },
    };
  }

  /** The demo has no payment page: the top-up lands at once. */
  async checkout(amountUsd: number) {
    this.credits.push({
      id: rid('pay_demo_', 10),
      ts: Date.now(),
      kind: 'topup',
      usd_micros: Math.round(amountUsd * 1e6),
      note: 'Card payment (demo)',
    });
    return { checkout_url: '/demo/billing?topup=done' };
  }

  async generations() {
    await this.ready;
    return [...this.generationsList].reverse().slice(0, 50);
  }

  subscribe(listener: (row: ReceiptRow) => void) {
    this.listeners.add(listener);
    if (this.listeners.size === 1) void this.ready.then(() => this.schedule());
    return () => {
      this.listeners.delete(listener);
      if (!this.listeners.size) clearTimeout(this.timer);
    };
  }
}

let shared: DemoSource | undefined;
export function demoSource(): DemoSource {
  shared ??= new DemoSource();
  return shared;
}
