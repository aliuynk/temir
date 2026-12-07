// End-to-end: a real `wrangler dev` (workerd + SQLite Durable Objects) in front of a mock
// OpenAI / Anthropic / MCP upstream. Run with `pnpm --filter @temir/edge e2e`.
import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { parseReceipts, verifyChain, verifyCheckpoint } from 'temir-receipt';

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, '..');
const EDGE = 'http://localhost:8787';
const MOCK = 'http://localhost:8790';
const children = [];
let failures = 0;

function check(name, condition, detail = '') {
  if (condition) console.log(`  ✓ ${name}`);
  else {
    failures += 1;
    console.log(`  ✗ ${name} ${detail}`);
  }
}

function start(cmd, args, opts = {}) {
  const child = spawn(cmd, args, { cwd: root, stdio: ['ignore', 'pipe', 'pipe'], ...opts });
  child.stdout.on('data', (d) => process.env.E2E_VERBOSE && process.stdout.write(d));
  child.stderr.on('data', (d) => process.env.E2E_VERBOSE && process.stderr.write(d));
  children.push(child);
  return child;
}

async function waitFor(url, timeoutMs = 60_000) {
  const until = Date.now() + timeoutMs;
  while (Date.now() < until) {
    try {
      const res = await fetch(url);
      if (res.ok) return;
    } catch {}
    await new Promise((r) => setTimeout(r, 300));
  }
  throw new Error(`timed out waiting for ${url}`);
}

const api = (adminKey) => async (method, path, body) => {
  const res = await fetch(`${EDGE}${path}`, {
    method,
    headers: { authorization: `Bearer ${adminKey}`, 'content-type': 'application/json' },
    body: body ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  const json = text ? JSON.parse(text) : null;
  if (!res.ok) throw new Error(`${method} ${path} → ${res.status} ${text}`);
  return json;
};

async function main() {
  const dist = join(root, '../web/dist');
  if (!existsSync(join(dist, 'index.html'))) {
    mkdirSync(dist, { recursive: true });
    writeFileSync(join(dist, 'index.html'), '<!doctype html><title>Temir</title>');
  }

  start('node', [join(here, 'mock-upstream.mjs')]);
  start('npx', [
    'wrangler',
    'dev',
    '--port',
    '8787',
    '--ip',
    '127.0.0.1',
    '--persist-to',
    join(root, '.wrangler/e2e-state'),
  ]);
  await waitFor(`${MOCK}/health`).catch(() => {});
  await waitFor(`${EDGE}/api/health`, 90_000);
  console.log('Temir edge is up\n');

  const health = await (await fetch(`${EDGE}/api/health`)).json();
  check(
    'health names the serving version',
    typeof health.version?.id === 'string',
    JSON.stringify(health.version),
  );

  // ── workspace, providers, agent ──
  const created = await (
    await fetch(`${EDGE}/api/workspaces`, { method: 'POST', body: JSON.stringify({ name: 'E2E' }) })
  ).json();
  const admin = api(created.admin_key);
  check('workspace created', /^tma_/.test(created.admin_key));

  await admin('POST', '/api/v1/routes', {
    id: 'openai',
    kind: 'openai',
    base_url: `${MOCK}/v1`,
    secret: 'sk-upstream-openai',
  });
  await admin('POST', '/api/v1/routes', {
    id: 'flaky',
    kind: 'openai',
    base_url: `${MOCK}/down`,
    secret: 'x',
    config: { fallback: ['openai'] },
  });
  await admin('POST', '/api/v1/routes', {
    id: 'cfdown',
    kind: 'openai',
    base_url: `${MOCK}/cfdown`,
    secret: 'x',
    config: { fallback: ['openai'] },
  });
  await admin('POST', '/api/v1/routes', {
    id: 'anthropic',
    kind: 'anthropic',
    base_url: MOCK,
    secret: 'sk-ant-upstream',
  });
  await admin('POST', '/api/v1/routes', {
    id: 'github',
    kind: 'mcp',
    base_url: `${MOCK}/mcp`,
    secret: 'ghp-upstream',
    config: { per_call_usd_micros: 1000, tool_prices: { create_issue: 20_000 } },
  });
  const { agent, key } = await admin('POST', '/api/v1/agents', {
    name: 'support-bot',
    policy: { daily_usd_micros: 40_000, tools: ['github:get_*', 'github:create_issue'] },
  });
  check('agent created with a key', agent.id && /^tmr_/.test(key.key));
  const agentKey = key.key;

  // ── OpenAI, non-streaming ──
  const chat = await fetch(`${EDGE}/p/openai/chat/completions`, {
    method: 'POST',
    headers: { authorization: `Bearer ${agentKey}`, 'content-type': 'application/json' },
    body: JSON.stringify({ model: 'gpt-5-mini', messages: [{ role: 'user', content: 'hi' }] }),
  });
  const chatBody = await chat.json();
  check(
    'OpenAI call passes through',
    chat.status === 200 && chatBody.choices?.length === 1,
    chat.status,
  );
  // 1000 uncached × 0.25 + 200 cached × 0.025 + 300 × 2 = 250 + 5 + 600 = 855 µ$
  check(
    'cost header is exact',
    chat.headers.get('temir-cost-usd') === '0.000855',
    chat.headers.get('temir-cost-usd'),
  );
  check('receipt id header', /^rcpt_/.test(chat.headers.get('temir-receipt-id') ?? ''));

  // ── OpenAI, streaming ──
  const stream = await fetch(`${EDGE}/p/openai/chat/completions`, {
    method: 'POST',
    headers: { authorization: `Bearer ${agentKey}`, 'content-type': 'application/json' },
    body: JSON.stringify({
      model: 'gpt-5-mini',
      stream: true,
      messages: [{ role: 'user', content: 'hi' }],
    }),
  });
  const streamed = await stream.text();
  check('stream passes through', streamed.includes('[DONE]') && streamed.includes('Temir'));
  const streamReceiptId = stream.headers.get('temir-receipt-id');
  await new Promise((r) => setTimeout(r, 300));
  const streamReceipt = await admin('GET', `/api/v1/receipts/${streamReceiptId}`);
  // 800 × 0.25 + 120 × 2 = 200 + 240 = 440 µ$
  check(
    'stream is priced from injected usage',
    streamReceipt.payload.cost.usd_micros === 440,
    streamReceipt.payload.cost.usd_micros,
  );
  check('stream receipt marked streamed', streamReceipt.payload.outcome.streamed === true);

  // ── Anthropic ──
  const msg = await fetch(`${EDGE}/p/anthropic/v1/messages`, {
    method: 'POST',
    headers: {
      'x-api-key': agentKey,
      'content-type': 'application/json',
      'anthropic-version': '2023-06-01',
    },
    body: JSON.stringify({
      model: 'claude-haiku-5-5',
      max_tokens: 100,
      messages: [{ role: 'user', content: 'hi' }],
    }),
  });
  // 400 × 0.1 + 1000 × 0.01 + 90 × 0.5 = 40 + 10 + 45 = 95 µ$
  check(
    'Anthropic call with x-api-key',
    msg.status === 200 && msg.headers.get('temir-cost-usd') === '0.000095',
    msg.headers.get('temir-cost-usd'),
  );

  // ── failover ──
  const fo = await fetch(`${EDGE}/p/flaky/chat/completions`, {
    method: 'POST',
    headers: { authorization: `Bearer ${agentKey}`, 'content-type': 'application/json' },
    body: JSON.stringify({ model: 'gpt-5-mini', messages: [{ role: 'user', content: 'hi' }] }),
  });
  const foReceipt = await admin('GET', `/api/v1/receipts/${fo.headers.get('temir-receipt-id')}`);
  check(
    'failover serves from the backup',
    fo.status === 200 && foReceipt.payload.outcome.failover === true,
  );
  check(
    'both attempts recorded',
    foReceipt.payload.outcome.attempts.map((a) => a.status).join(',') === '503,200',
  );
  const cf = await fetch(`${EDGE}/p/cfdown/chat/completions`, {
    method: 'POST',
    headers: { authorization: `Bearer ${agentKey}`, 'content-type': 'application/json' },
    body: JSON.stringify({ model: 'gpt-5-mini', messages: [{ role: 'user', content: 'hi' }] }),
  });
  await cf.text();
  const cfReceipt = await admin('GET', `/api/v1/receipts/${cf.headers.get('temir-receipt-id')}`);
  check(
    'fails over on a Cloudflare origin error (530)',
    cf.status === 200 &&
      cfReceipt.payload.outcome.attempts.map((a) => a.status).join(',') === '530,200',
  );

  // ── MCP ──
  const mcp = (body) =>
    fetch(`${EDGE}/mcp/github`, {
      method: 'POST',
      headers: {
        authorization: `Bearer ${agentKey}`,
        'content-type': 'application/json',
        accept: 'application/json, text/event-stream',
      },
      body: JSON.stringify(body),
    });
  const init = await mcp({
    jsonrpc: '2.0',
    id: 1,
    method: 'initialize',
    params: {
      protocolVersion: '2025-06-18',
      capabilities: {},
      clientInfo: { name: 'e2e', version: '1' },
    },
  });
  check(
    'MCP initialize passes through with session id',
    init.headers.get('mcp-session-id') === 'sess-1',
  );
  const list = await (await mcp({ jsonrpc: '2.0', id: 2, method: 'tools/list' })).text();
  check(
    'tools/list hides tools the agent may not call',
    list.includes('get_issue') && !list.includes('delete_repo'),
  );
  const allowed = await mcp({
    jsonrpc: '2.0',
    id: 3,
    method: 'tools/call',
    params: { name: 'create_issue', arguments: {} },
  });
  const allowedBody = await allowed.json();
  check(
    'allowed tool call runs and is priced',
    allowedBody.result?.content?.[0]?.text === 'ran create_issue' &&
      allowed.headers.get('temir-cost-usd') === '0.020000',
  );
  const streamedTool = await mcp({
    jsonrpc: '2.0',
    id: 5,
    method: 'tools/call',
    params: { name: 'get_issue', arguments: {} },
  });
  const streamedText = await streamedTool.text();
  check(
    'streamed tool call carries its price up front',
    (streamedTool.headers.get('content-type') ?? '').includes('text/event-stream') &&
      streamedText.includes('ran get_issue') &&
      streamedTool.headers.get('temir-cost-usd') === '0.001000',
    streamedTool.headers.get('temir-cost-usd'),
  );
  const blocked = await (
    await mcp({
      jsonrpc: '2.0',
      id: 4,
      method: 'tools/call',
      params: { name: 'delete_repo', arguments: {} },
    })
  ).json();
  check(
    'disallowed tool call comes back as a tool error',
    blocked.result?.isError === true && blocked.result._meta.temir.reason === 'tool_not_allowed',
  );

  // ── budget ──
  let lastStatus = 0;
  let lastBody;
  for (let i = 0; i < 6 && lastStatus !== 402; i++) {
    const r = await mcp({
      jsonrpc: '2.0',
      id: 10 + i,
      method: 'tools/call',
      params: { name: 'create_issue', arguments: {} },
    });
    lastBody = await r.json();
    lastStatus = lastBody.result?._meta?.temir?.reason === 'budget_exceeded' ? 402 : r.status;
  }
  check('budget stops tool calls once spent', lastStatus === 402, JSON.stringify(lastBody));
  // The LLM call still fits the remaining $0.0178, so lower the budget below what is spent.
  await admin('PATCH', `/api/v1/agents/${agent.id}`, { policy: { daily_usd_micros: 20_000 } });
  const over = await fetch(`${EDGE}/p/openai/chat/completions`, {
    method: 'POST',
    headers: { authorization: `Bearer ${agentKey}`, 'content-type': 'application/json' },
    body: JSON.stringify({ model: 'gpt-5-mini', messages: [] }),
  });
  const overBody = await over.json();
  check(
    'budget stops LLM calls with 402',
    over.status === 402 && overBody.error.type === 'temir_budget_exceeded',
  );

  // ── keys and pause ──
  const bad = await fetch(`${EDGE}/p/openai/chat/completions`, {
    method: 'POST',
    headers: { authorization: 'Bearer sk-not-temir' },
  });
  check('non-Temir key is refused', bad.status === 401);
  await admin('PATCH', `/api/v1/agents/${agent.id}`, {
    status: 'paused',
    policy: { daily_usd_micros: 10_000_000 },
  });
  const paused = await fetch(`${EDGE}/p/openai/chat/completions`, {
    method: 'POST',
    headers: { authorization: `Bearer ${agentKey}`, 'content-type': 'application/json' },
    body: JSON.stringify({ model: 'gpt-5-mini', messages: [] }),
  });
  check(
    'paused agent is blocked',
    paused.status === 403 && (await paused.json()).error.type === 'temir_agent_paused',
  );

  // ── overview, public receipt, export + verify ──
  const overview = await admin('GET', '/api/v1/overview');
  check(
    'overview counts calls and denials',
    overview.today.calls >= 9 && overview.today.denied >= 3,
    JSON.stringify(overview.today),
  );
  check('overview lists the failovers', overview.today.failovers === 2);
  const hourlyCalls = overview.hourly.reduce((n, h) => n + h.calls, 0);
  const routeCalls = overview.routes.reduce((n, r) => n + r.today_calls, 0);
  check(
    'hourly rollup matches the day',
    hourlyCalls === overview.today.calls && routeCalls === overview.today.calls,
    `${hourlyCalls} ${routeCalls} ${overview.today.calls}`,
  );
  check(
    'agents show their last call',
    overview.agents.every((a) => a.today_calls === 0 || a.last_call_at > 0),
  );
  check(
    'month total includes today',
    overview.month.usd_micros === overview.today.usd_micros &&
      overview.month.calls === overview.today.calls &&
      overview.agents.every((a) => a.month_usd_micros === a.today_usd_micros),
    JSON.stringify({ month: overview.month, today: overview.today }),
  );

  const pub = await fetch(
    `${EDGE}/api/r/${created.workspace.id}/${chat.headers.get('temir-receipt-id')}`,
  );
  check('public receipt link works without a key', pub.status === 200);

  const exportText = await (
    await fetch(`${EDGE}/api/v1/export`, {
      headers: { authorization: `Bearer ${created.admin_key}` },
    })
  ).text();
  const keys = await (await fetch(`${EDGE}/.well-known/temir-keys.json`)).json();
  const receipts = parseReceipts(exportText);
  const chain = await verifyChain(receipts, keys, { expectedPrev: null });
  check(
    `exported chain of ${receipts.length} receipts verifies`,
    chain.ok,
    chain.problems.join('; '),
  );
  const checkpoint = await admin('GET', '/api/v1/checkpoint');
  const cp = await verifyCheckpoint(checkpoint, keys, chain);
  check('checkpoint matches the chain head', cp.ok, cp.problems.join('; '));

  const tampered = structuredClone(receipts);
  tampered[0].payload.cost.usd_micros = 1;
  check('a changed receipt fails verification', !(await verifyChain(tampered, keys)).ok);
  check(
    'dropping a receipt is detected',
    !(await verifyCheckpoint(checkpoint, keys, await verifyChain(receipts.slice(0, -1), keys))).ok,
  );

  // ── workspaces that do not exist, abuse limits ──
  const ghost = `w${'Z'.repeat(11)}`;
  const ghostAdmin = await fetch(`${EDGE}/api/v1/overview`, {
    headers: { authorization: `Bearer tma_${ghost}_${'a'.repeat(32)}` },
  });
  const ghostAgent = await fetch(`${EDGE}/p/openai/chat/completions`, {
    method: 'POST',
    headers: { authorization: `Bearer tmr_${ghost}_${'a'.repeat(32)}` },
    body: '{}',
  });
  const ghostReceipt = await fetch(`${EDGE}/api/r/${ghost}/rcpt_x`);
  check(
    'unknown workspace is refused',
    ghostAdmin.status === 404 && ghostAgent.status === 401 && ghostReceipt.status === 404,
    `${ghostAdmin.status} ${ghostAgent.status} ${ghostReceipt.status}`,
  );
  let signupLimited = false;
  for (let i = 0; i < 8 && !signupLimited; i++) {
    const res = await fetch(`${EDGE}/api/workspaces`, { method: 'POST', body: '{}' });
    signupLimited = res.status === 429;
  }
  check('sign-ups are rate limited per address', signupLimited);
}

main()
  .catch((error) => {
    failures += 1;
    console.error(error);
  })
  .finally(() => {
    for (const child of children) child.kill('SIGTERM');
    console.log(failures ? `\n${failures} check(s) failed` : '\nall checks passed');
    process.exit(failures ? 1 : 0);
  });
