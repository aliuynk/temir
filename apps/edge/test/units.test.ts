import { describe, expect, it } from 'vitest';

import { parseKey, makeKey, randomId } from '../src/ids';
import {
  blockedToolResult,
  filterToolsList,
  parseMcpRequest,
  toolCallOf,
  toolCallSucceeded,
} from '../src/mcp';
import {
  decide,
  DEFAULT_POLICY,
  headroom,
  isHard,
  normalizePolicy,
  toolAllowed,
  type AgentPolicy,
} from '../src/policy';
import {
  affordableOutputTokens,
  ceilingCost,
  computeCost,
  findPrice,
  findToolPrice,
  inputCeilingRate,
  maximumCost,
  minimumCost,
  tokenCost,
} from '../src/pricing';
import { bodyFor, forward, outputLimitField } from '../src/proxy';
import type { ResolvedRoute } from '../src/types';
import { normalizeUsage, StreamUsageParser, usageFromJson } from '../src/usage';

const policy = (overrides: Partial<AgentPolicy> = {}): AgentPolicy => ({
  ...DEFAULT_POLICY,
  ...overrides,
});

describe('pricing', () => {
  it('finds models through vendor prefixes and dated snapshots', () => {
    expect(findPrice('gpt-5-mini')?.input).toBe(0.25);
    expect(findPrice('openai/gpt-5-mini')?.input).toBe(0.25);
    expect(findPrice('gpt-4o-2024-08-06')?.input).toBe(2.5);
    expect(findPrice('gpt-4o-mini-2024-07-18')?.input).toBe(0.15);
    expect(findPrice('claude-sonnet-5-5')?.output).toBe(10);
    expect(findPrice('some-unknown-model')).toBeUndefined();
  });

  it('lets a route override the table', () => {
    expect(findPrice('my-model', { 'my-model': { input: 1, output: 2 } })?.output).toBe(2);
  });

  it('prices tokens exactly in micro-dollars', () => {
    // 1,000 input at $0.25/M = 250 µ$, 500 output at $2/M = 1,000 µ$
    expect(tokenCost({ input_tokens: 1000, output_tokens: 500 }, { input: 0.25, output: 2 })).toBe(
      1250,
    );
    // cached tokens default to 10% of input
    expect(tokenCost({ cached_input_tokens: 1000 }, { input: 1, output: 1 })).toBe(100);
  });

  it('marks unknown models as unpriced instead of guessing', () => {
    expect(computeCost({ kind: 'llm', model: 'mystery', usage: { input_tokens: 10 } })).toEqual({
      usd_micros: 0,
      basis: 'unpriced',
    });
  });

  it('charges per tool and per call', () => {
    expect(
      computeCost({
        kind: 'tool',
        tool: 'create_refund',
        toolPrices: { create_refund: 5000 },
        perCallMicros: 100,
      }).usd_micros,
    ).toBe(5000);
    expect(
      computeCost({ kind: 'tool', tool: 'search', toolPrices: {}, perCallMicros: 100 }).usd_micros,
    ).toBe(100);
  });

  it('estimates the least and most a call can cost', () => {
    const ctx = { kind: 'llm' as const, model: 'gpt-5', requestBytes: 4000 };
    expect(minimumCost(ctx)).toBe(1250);
    expect(maximumCost({ ...ctx, maxOutputTokens: 1000 })).toBe(1250 + 10_000);
    expect(maximumCost(ctx)).toBeUndefined();
  });
});

describe('tool prices', () => {
  it('prefers an exact entry, then the longest pattern', () => {
    const prices = { create_refund: 20_000, 'search_*': 1_000, 'search_code*': 3_000, '*': 10 };
    expect(findToolPrice('create_refund', prices)).toBe(20_000);
    expect(findToolPrice('search_issues', prices)).toBe(1_000);
    expect(findToolPrice('search_code_v2', prices)).toBe(3_000);
    expect(findToolPrice('list_repos', prices)).toBe(10);
    expect(findToolPrice('x', {})).toBeUndefined();
    expect(
      computeCost({ kind: 'tool', tool: 'search_issues', toolPrices: prices, perCallMicros: 5 }),
    ).toEqual({ usd_micros: 1_000, basis: 'per_call' });
  });
});

describe('usage', () => {
  it('normalizes OpenAI chat usage, subtracting cached tokens', () => {
    expect(
      normalizeUsage({
        prompt_tokens: 1000,
        completion_tokens: 50,
        prompt_tokens_details: { cached_tokens: 400 },
      }),
    ).toEqual({
      input_tokens: 600,
      output_tokens: 50,
      cached_input_tokens: 400,
    });
  });

  it('normalizes Anthropic usage with cache fields', () => {
    expect(
      normalizeUsage({
        input_tokens: 20,
        output_tokens: 300,
        cache_read_input_tokens: 1000,
        cache_creation_input_tokens: 50,
      }),
    ).toEqual({
      input_tokens: 20,
      output_tokens: 300,
      cached_input_tokens: 1000,
      cache_write_input_tokens: 50,
    });
  });

  it('reads the Responses API shape', () => {
    expect(
      usageFromJson({
        model: 'gpt-5',
        response: { usage: { input_tokens: 10, output_tokens: 5 } },
      }),
    ).toEqual({
      model: 'gpt-5',
      usage: { input_tokens: 10, output_tokens: 5 },
    });
  });

  it('collects usage from an OpenAI stream split across chunks', () => {
    const parser = new StreamUsageParser();
    const text =
      'data: {"id":"1","model":"gpt-5-mini","choices":[{"delta":{"content":"hi"}}]}\n\n' +
      'data: {"id":"1","choices":[],"usage":{"prompt_tokens":12,"completion_tokens":3}}\n\ndata: [DONE]\n\n';
    const bytes = new TextEncoder().encode(text);
    parser.push(bytes.slice(0, 40));
    parser.push(bytes.slice(40, 101));
    parser.push(bytes.slice(101));
    parser.finish();
    expect(parser.model).toBe('gpt-5-mini');
    expect(parser.usage).toEqual({ input_tokens: 12, output_tokens: 3 });
  });

  it('merges Anthropic message_start and message_delta usage', () => {
    const parser = new StreamUsageParser();
    parser.push(
      new TextEncoder().encode(
        'event: message_start\ndata: {"type":"message_start","message":{"model":"claude-haiku-5-5","usage":{"input_tokens":25,"output_tokens":1,"cache_read_input_tokens":0}}}\n\n' +
          'event: message_delta\ndata: {"type":"message_delta","usage":{"output_tokens":42}}\n\n',
      ),
    );
    parser.finish();
    expect(parser.model).toBe('claude-haiku-5-5');
    expect(parser.usage?.input_tokens).toBe(25);
    expect(parser.usage?.output_tokens).toBe(42);
  });
});

describe('policy', () => {
  const budget = { day_spent: 0, month_spent: 0, reserved: 0 };

  it('allows a call inside the budget', () => {
    expect(
      decide({ status: 'active', policy: policy(), route: 'openai', budget, minimum: 100 }),
    ).toEqual({ allow: true });
  });

  it('blocks paused agents first', () => {
    expect(
      decide({
        status: 'paused',
        policy: policy({ routes: [] }),
        route: 'openai',
        budget,
        minimum: 0,
      }),
    ).toEqual({
      allow: false,
      reason: 'agent_paused',
    });
  });

  it('blocks once the daily budget is spent', () => {
    const result = decide({
      status: 'active',
      policy: policy({ daily_usd_micros: 1000 }),
      route: 'openai',
      budget: { ...budget, day_spent: 1000 },
      minimum: 0,
    });
    expect(result).toEqual({ allow: false, reason: 'budget_exceeded' });
  });

  it('counts in-flight reservations against the budget', () => {
    const result = decide({
      status: 'active',
      policy: policy({ daily_usd_micros: 1000 }),
      route: 'openai',
      budget: { ...budget, day_spent: 500, reserved: 400 },
      minimum: 200,
    });
    expect(result).toEqual({ allow: false, reason: 'budget_exceeded' });
  });

  it('enforces the monthly limit and the per-call cap', () => {
    expect(
      decide({
        status: 'active',
        policy: policy({ daily_usd_micros: null, monthly_usd_micros: 10 }),
        route: 'x',
        budget: { ...budget, month_spent: 10 },
        minimum: 0,
      }),
    ).toEqual({ allow: false, reason: 'budget_exceeded' });
    expect(
      decide({
        status: 'active',
        policy: policy({ per_call_usd_micros: 100 }),
        route: 'x',
        budget,
        minimum: 10,
        maximum: 500,
      }),
    ).toEqual({
      allow: false,
      reason: 'call_cap_exceeded',
    });
  });

  it('matches tool patterns per route', () => {
    const p = policy({ tools: ['github:get_*', 'stripe:list_charges', 'search'] });
    expect(toolAllowed(p, 'github', 'get_issue')).toBe(true);
    expect(toolAllowed(p, 'github', 'delete_repo')).toBe(false);
    expect(toolAllowed(p, 'stripe', 'create_refund')).toBe(false);
    expect(toolAllowed(p, 'brave', 'search')).toBe(true);
    expect(
      decide({
        status: 'active',
        policy: p,
        route: 'github',
        tool: 'delete_repo',
        budget,
        minimum: 0,
      }),
    ).toEqual({
      allow: false,
      reason: 'tool_not_allowed',
    });
  });

  it('validates policy input', () => {
    expect(normalizePolicy({ daily_usd_micros: 2.4 }).daily_usd_micros).toBe(2);
    expect(() => normalizePolicy({ daily_usd_micros: -1 })).toThrow();
    expect(normalizePolicy({ routes: ['openai', ' '] }).routes).toEqual(['openai']);
  });
});

describe('hard limit', () => {
  const budget = { day_spent: 0, month_spent: 0, reserved: 0 };
  const soft = (overrides: Partial<AgentPolicy> = {}) =>
    policy({ hard_limit: false, ...overrides });

  it('is on for new agents and off for agents made before it existed', () => {
    expect(normalizePolicy({}).hard_limit).toBe(true);
    const old = { ...DEFAULT_POLICY } as Partial<AgentPolicy>;
    delete old.hard_limit;
    expect(normalizePolicy({ daily_usd_micros: 1 }, old as AgentPolicy).hard_limit).toBe(false);
    expect(normalizePolicy({ hard_limit: false }).hard_limit).toBe(false);
  });

  it('holds only when there is a limit to hold', () => {
    expect(isHard(policy())).toBe(true);
    expect(isHard(policy({ daily_usd_micros: null }))).toBe(false);
    expect(isHard(policy({ daily_usd_micros: null, monthly_usd_micros: 9 }))).toBe(true);
    expect(isHard(soft())).toBe(false);
  });

  it('counts the most a call can cost, where a soft limit counts the least', () => {
    const input = {
      status: 'active' as const,
      route: 'openai',
      budget: { ...budget, day_spent: 900 },
      minimum: 10,
      maximum: 200,
    };
    expect(decide({ ...input, policy: soft({ daily_usd_micros: 1000 }) })).toEqual({ allow: true });
    expect(decide({ ...input, policy: policy({ daily_usd_micros: 1000 }) })).toEqual({
      allow: false,
      reason: 'budget_exceeded',
    });
    expect(decide({ ...input, policy: policy({ daily_usd_micros: 1100 }) })).toEqual({
      allow: true,
    });
  });

  it('refuses models it cannot price, and only under a hard limit', () => {
    const input = {
      status: 'active' as const,
      route: 'openai',
      budget,
      minimum: 0,
      unpriced: true,
    };
    expect(decide({ ...input, policy: policy() })).toEqual({
      allow: false,
      reason: 'unpriced_model',
    });
    expect(decide({ ...input, policy: soft() })).toEqual({ allow: true });
  });

  it('finds the headroom of the tightest limit', () => {
    const p = policy({
      daily_usd_micros: 1000,
      monthly_usd_micros: 5000,
      per_call_usd_micros: 700,
    });
    expect(headroom(p, { day_spent: 100, month_spent: 4800, reserved: 50 })).toBe(150);
    expect(headroom(p, { day_spent: 0, month_spent: 0, reserved: 0 })).toBe(700);
    expect(headroom(p, { day_spent: 2000, month_spent: 0, reserved: 0 })).toBe(0);
    expect(
      headroom(policy({ daily_usd_micros: null }), { day_spent: 0, month_spent: 0, reserved: 0 }),
    ).toBeNull();
  });

  it('prices the ceiling at the dearest input rate, never below what is billed', () => {
    const price = findPrice('claude-opus-5-5')!; // $4 in, $20 out, cache write 1.25× = $5
    expect(inputCeilingRate(price)).toBe(5);
    expect(ceilingCost(price, 1000, 500, 2)).toBe(1000 * 5 + 2 * 500 * 20);
    // Whatever mix of plain, cached and cache-written input the provider reports, the bill fits.
    for (const usage of [
      { input_tokens: 1000, output_tokens: 500 },
      { cached_input_tokens: 1000, output_tokens: 500 },
      { cache_write_input_tokens: 1000, output_tokens: 500 },
    ])
      expect(tokenCost(usage, price)).toBeLessThanOrEqual(ceilingCost(price, 1000, 500));
    // The output the room pays for, once the input is covered.
    expect(affordableOutputTokens(price, 1000, 25_000)).toBe(1000);
    expect(affordableOutputTokens(price, 1000, 1_000)).toBe(0);
    expect(affordableOutputTokens(findPrice('text-embedding-3-small')!, 10, 1)).toBe(
      Number.POSITIVE_INFINITY,
    );
  });

  it('names the output limit field of each API', () => {
    expect(outputLimitField('openai', '/chat/completions', 'https://api.openai.com/v1')).toBe(
      'max_completion_tokens',
    );
    expect(outputLimitField('openai', '/chat/completions', 'https://openrouter.ai/api/v1')).toBe(
      'max_tokens',
    );
    expect(outputLimitField('openai', '/responses', 'https://api.openai.com/v1')).toBe(
      'max_output_tokens',
    );
    expect(outputLimitField('anthropic', '/v1/messages', 'https://api.anthropic.com')).toBe(
      'max_tokens',
    );
    expect(outputLimitField('anthropic', '/v1/messages/count_tokens', 'https://x')).toBeNull();
    expect(outputLimitField('openai', '/embeddings', 'https://api.openai.com/v1')).toBeNull();
    expect(outputLimitField('http', '/chat/completions', 'https://x')).toBeNull();
  });
});

describe('mcp', () => {
  it('finds a tool call', () => {
    const parsed = parseMcpRequest(
      '{"jsonrpc":"2.0","id":7,"method":"tools/call","params":{"name":"get_issue","arguments":{}}}',
    );
    expect(toolCallOf(parsed!.messages[0]!)).toEqual({ id: 7, name: 'get_issue' });
  });

  it('filters tools/list in JSON and SSE', () => {
    const body = JSON.stringify({
      jsonrpc: '2.0',
      id: 1,
      result: { tools: [{ name: 'get_issue' }, { name: 'delete_repo' }] },
    });
    const allow = (tool: string) => tool.startsWith('get_');
    expect(JSON.parse(filterToolsList(body, 'application/json', allow)).result.tools).toEqual([
      { name: 'get_issue' },
    ]);
    const sse = `event: message\ndata: ${body}\n\n`;
    expect(filterToolsList(sse, 'text/event-stream', allow)).toContain('get_issue');
    expect(filterToolsList(sse, 'text/event-stream', allow)).not.toContain('delete_repo');
  });

  it('reads tool success and errors', () => {
    expect(
      toolCallSucceeded('{"jsonrpc":"2.0","id":1,"result":{"content":[]}}', 'application/json'),
    ).toBe(true);
    expect(
      toolCallSucceeded('{"jsonrpc":"2.0","id":1,"result":{"isError":true}}', 'application/json'),
    ).toBe(false);
    expect(
      toolCallSucceeded(
        'data: {"jsonrpc":"2.0","id":1,"error":{"code":1,"message":"x"}}\n',
        'text/event-stream',
      ),
    ).toBe(false);
  });

  it('returns blocked calls as readable tool errors', () => {
    const result = blockedToolResult(3, 'Blocked by Temir', { reason: 'tool_not_allowed' });
    expect(result.result?.isError).toBe(true);
    expect(result.id).toBe(3);
  });
});

describe('keys', () => {
  it('round-trips agent and admin keys', () => {
    const ws = `w${randomId(11)}`;
    const agent = makeKey('agent', ws);
    expect(parseKey(agent.key)).toEqual({ kind: 'agent', workspace: ws, secret: agent.secret });
    expect(parseKey(makeKey('admin', ws).key)?.kind).toBe('admin');
    expect(parseKey('sk-proj-123')).toBeNull();
  });
});

describe('forward', () => {
  const route = (id: string): ResolvedRoute => ({
    id,
    kind: 'openai',
    base_url: `https://${id}.test/v1`,
    config: {
      fallback: [],
      timeout_ms: 5000,
      per_call_usd_micros: null,
      tool_prices: {},
      model_prices: {},
      model_map: { 'gpt-5': `${id}/gpt-5` },
    },
    auth: { header: 'authorization', value: `Bearer ${id}-secret` },
  });

  it('fails over on 503 and records every attempt', async () => {
    const seen: { url: string; auth: string | null; body: string }[] = [];
    const fetcher = (async (url: string, init: RequestInit) => {
      seen.push({
        url,
        auth: new Headers(init.headers).get('authorization'),
        body: String(init.body),
      });
      return new Response('{}', { status: url.includes('primary') ? 503 : 200 });
    }) as unknown as typeof fetch;
    const body = new TextEncoder().encode('{"model":"gpt-5"}').buffer as ArrayBuffer;
    const result = await forward(
      [route('primary'), route('backup')],
      {
        method: 'POST',
        path: '/chat/completions',
        headers: new Headers({
          authorization: 'Bearer tmr_agent_key',
          'content-type': 'application/json',
        }),
        body,
        json: { model: 'gpt-5' },
      },
      fetcher,
    );
    expect(result.served?.id).toBe('backup');
    expect(result.attempts.map((a) => a.status)).toEqual([503, 200]);
    expect(seen[1]!.auth).toBe('Bearer backup-secret');
    expect(JSON.parse(seen[1]!.body).model).toBe('backup/gpt-5');
  });

  it('fails over when Cloudflare reports the origin unreachable (530)', async () => {
    const fetcher = (async (url: string) =>
      new Response('{}', {
        status: url.includes('primary') ? 530 : 200,
      })) as unknown as typeof fetch;
    const result = await forward(
      [route('primary'), route('backup')],
      { method: 'POST', path: '/x', headers: new Headers(), body: null, json: null },
      fetcher,
    );
    expect(result.served?.id).toBe('backup');
    expect(result.attempts.map((a) => a.status)).toEqual([530, 200]);
  });

  it('asks OpenAI streams to report usage', () => {
    const r = route('openai');
    const out = bodyFor(r, {
      method: 'POST',
      path: '/chat/completions',
      headers: new Headers(),
      body: new ArrayBuffer(1),
      json: { model: 'x', stream: true },
    });
    expect(JSON.parse(String(out)).stream_options).toEqual({ include_usage: true });
  });

  it('sets the output limit a hard limit counts on, in the field each provider reads', () => {
    const request = (json: Record<string, unknown>) => ({
      method: 'POST',
      path: '/chat/completions',
      headers: new Headers(),
      body: new ArrayBuffer(1),
      json,
      outputCap: 900,
    });
    const openai = { ...route('openai'), base_url: 'https://api.openai.com/v1' };
    expect(JSON.parse(String(bodyFor(openai, request({ model: 'x' })))).max_completion_tokens).toBe(
      900,
    );
    expect(JSON.parse(String(bodyFor(route('other'), request({ model: 'x' })))).max_tokens).toBe(
      900,
    );
    // A request that names its own limit is sent as it came.
    const own = request({ model: 'x', max_tokens: 50 });
    expect(bodyFor(openai, own)).toBe(own.body);
  });
});
