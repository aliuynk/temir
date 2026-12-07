// End-to-end: a real `wrangler dev` (workerd + SQLite Durable Objects) in front of a mock
// OpenAI / Anthropic / MCP upstream. Run with `pnpm --filter @temir/edge e2e`.
import { spawn } from 'node:child_process';
import { createHmac } from 'node:crypto';
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { parseReceipts, verifyChain, verifyCheckpoint } from 'temir-receipt';

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, '..');
const EDGE = 'http://localhost:8787';
const MOCK = 'http://localhost:8790';
// Standard Webhooks secret for the mock payment provider: whsec_ + base64 of the key bytes.
const DODO_SECRET = `whsec_${Buffer.from('temir-e2e-webhook-secret-0123456789').toString('base64')}`;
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
  // Own process group, so stopping it also stops what npx and wrangler start underneath.
  const child = spawn(cmd, args, {
    cwd: root,
    stdio: ['ignore', 'pipe', 'pipe'],
    detached: true,
    ...opts,
  });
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

  start('node', [join(here, 'mock-upstream.mjs')], {
    env: { ...process.env, MOCK_DODO_WEBHOOK_SECRET: DODO_SECRET },
  });
  start('npx', [
    'wrangler',
    'dev',
    '--port',
    '8787',
    '--ip',
    '127.0.0.1',
    '--persist-to',
    join(root, '.wrangler/e2e-state'),
    // The models Temir sells, pointed at the mock upstreams.
    ...['OPENROUTER_API_KEY:sk-or-upstream', `OPENROUTER_BASE_URL:${MOCK}/openrouter`]
      .concat([
        'FAL_KEY:fal-upstream',
        `FAL_RUN_URL:${MOCK}/fal-run`,
        `FAL_QUEUE_URL:${MOCK}/fal-queue`,
      ])
      .concat([
        // Only the API key: Temir registers its webhook and reads the secret itself.
        'DODO_API_KEY:dodo_test_upstream',
        `DODO_BASE_URL:${MOCK}/dodo`,
      ])
      .concat(['ALLOW_DEV_OPS:true'])
      .flatMap((v) => ['--var', v]),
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

  await models();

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

// ───────────────────── models Temir sells ─────────────────────

const OPERATOR = `tmo_${createHmac('sha256', 'dev').update('temir-operator-v1').digest('hex')}`;
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

function signedWebhook(type, data) {
  const id = `msg_${Math.random().toString(36).slice(2)}`;
  const timestamp = Math.floor(Date.now() / 1000);
  const body = JSON.stringify({
    business_id: 'bus_mock',
    type,
    timestamp: new Date().toISOString(),
    data,
  });
  const key = Buffer.from(DODO_SECRET.slice(6), 'base64');
  const sig = createHmac('sha256', key).update(`${id}.${timestamp}.${body}`).digest('base64');
  return fetch(`${EDGE}/api/billing/dodo`, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      'webhook-id': id,
      'webhook-timestamp': String(timestamp),
      'webhook-signature': `v1,${sig}`,
    },
    body,
  });
}

async function models() {
  console.log('\nModels Temir sells');
  const list = await (await fetch(`${EDGE}/v1/models`)).json();
  check(
    'catalogue lists text, image and video models, all switched on',
    list.data.length >= 15 &&
      ['text', 'image', 'video'].every((k) => list.data.some((m) => m.kind === k)) &&
      list.data.every((m) => m.available),
    list.data.length,
  );

  const ws = await (
    await fetch(`${EDGE}/api/workspaces`, {
      method: 'POST',
      body: JSON.stringify({ name: 'Models' }),
    })
  ).json();
  const admin = api(ws.admin_key);
  const { agent, key } = await admin('POST', '/api/v1/agents', { name: 'media-bot' });
  const call = (path, payload, extra = {}) =>
    fetch(`${EDGE}${path}`, {
      method: 'POST',
      headers: { authorization: `Bearer ${key.key}`, 'content-type': 'application/json', ...extra },
      body: JSON.stringify(payload),
    });
  const chatReq = (model, more = {}) => ({
    model,
    messages: [{ role: 'user', content: 'hi' }],
    ...more,
  });

  const broke = await call('/v1/chat/completions', chatReq('anthropic/claude-haiku-5.5'));
  const brokeBody = await broke.json();
  check(
    'no credit, no call (402)',
    broke.status === 402 && brokeBody.error.type === 'temir_insufficient_credit',
    JSON.stringify(brokeBody),
  );

  const noOps = await fetch(`${EDGE}/api/ops/credits`, { method: 'POST', body: '{}' });
  check('operator API needs the operator token', noOps.status === 401);
  const granted = await (
    await fetch(`${EDGE}/api/ops/credits`, {
      method: 'POST',
      headers: { authorization: `Bearer ${OPERATOR}` },
      body: JSON.stringify({ workspace: ws.workspace.id, usd: 1, note: 'e2e' }),
    })
  ).json();
  check(
    'operator grants credit',
    granted.balance_usd_micros === 1_000_000,
    JSON.stringify(granted),
  );

  // 6,000 uncached × 0.12 + 4,000 cached × 0.012 + 2,000 × 0.6 = 720 + 48 + 1,200 = 1,968 µ$
  const chat = await call(
    '/v1/chat/completions',
    chatReq('anthropic/claude-haiku-5.5', {
      plugins: [{ id: 'web' }],
      models: ['openai/gpt-6.2-astra'],
    }),
  );
  const chatBody = await chat.json();
  const seen = await (await fetch(`${MOCK}/seen`)).json();
  check(
    "text call answers with Temir's model id",
    chat.status === 200 && chatBody.model === 'anthropic/claude-haiku-5.5',
    chat.status,
  );
  check(
    'text call is priced from the published rate',
    chat.headers.get('temir-cost-usd') === '0.001968',
    chat.headers.get('temir-cost-usd'),
  );
  check(
    'balance header counts down',
    chat.headers.get('temir-balance-usd') === '0.998032',
    chat.headers.get('temir-balance-usd'),
  );
  check(
    'upstream gets a price cap and no paid extras',
    seen.openrouter.provider?.max_price?.prompt === 0.1 &&
      seen.openrouter.provider?.max_price?.completion === 0.5 &&
      seen.openrouter.usage?.include === true &&
      seen.openrouter.plugins === undefined &&
      seen.openrouter.models === undefined,
    JSON.stringify(seen.openrouter),
  );

  const stream = await call('/v1/chat/completions', chatReq('openai/gpt-6-luna', { stream: true }));
  const streamText = await stream.text();
  await wait(300);
  const streamReceipt = await admin(
    'GET',
    `/api/v1/receipts/${stream.headers.get('temir-receipt-id')}`,
  );
  // 2,000 × 0.12 + 1,000 × 0.6 = 840 µ$
  check(
    'streamed text call is priced at the end',
    streamText.includes('[DONE]') && streamReceipt.payload.cost.usd_micros === 840,
    streamReceipt.payload.cost.usd_micros,
  );
  check(
    'receipt names the sold model and the temir route',
    streamReceipt.payload.action.route === 'temir' &&
      streamReceipt.payload.action.model === 'openai/gpt-6-luna',
  );

  const unknown = await call('/v1/chat/completions', chatReq('mystery/model'));
  check(
    'unknown model is a 404 that lists the catalogue',
    unknown.status === 404 &&
      (await unknown.json()).error.message.includes('anthropic/claude-sonnet-5.5'),
  );

  // ── images ──
  const image = await call('/v1/generations', {
    model: 'black-forest-labs/flux-schnell',
    input: { prompt: 'a lighthouse at dawn', num_images: 2, enable_safety_checker: false },
  });
  const imageBody = await image.json();
  const seenImage = (await (await fetch(`${MOCK}/seen`)).json()).fal;
  check(
    'image comes back in the same request',
    image.status === 200 &&
      imageBody.status === 'succeeded' &&
      imageBody.output.images.length === 2,
    JSON.stringify(imageBody),
  );
  check(
    'image is priced per image (2 × $0.0036)',
    image.headers.get('temir-cost-usd') === '0.007200',
    image.headers.get('temir-cost-usd'),
  );
  check(
    'safety checks stay on and priced fields are explicit',
    seenImage.model === 'fal-ai/flux/schnell' &&
      seenImage.input.enable_safety_checker === undefined &&
      seenImage.input.image_size === 'landscape_4_3',
    JSON.stringify(seenImage),
  );
  const tooBig = await call('/v1/generations', {
    model: 'black-forest-labs/flux-schnell',
    input: { prompt: 'x', image_size: { width: 2048, height: 2048 } },
  });
  check(
    'an image larger than its priced size is refused',
    tooBig.status === 400 && (await tooBig.json()).error.type === 'temir_invalid_input',
  );
  const refused = await call('/v1/generations', {
    model: 'google/nano-banana-2',
    input: { prompt: 'please refuse' },
  });
  const refusedBody = await refused.json();
  check(
    'an upstream refusal is not charged',
    refused.status === 422 && refusedBody.status === 'failed' && refusedBody.usd === 0,
    JSON.stringify(refusedBody),
  );

  // ── video ──
  const crash = await call('/v1/generations', {
    model: 'alibaba/wan-3',
    input: { prompt: 'crash nowebhook' },
  });
  const crashBody = await crash.json();
  let crashed = crashBody;
  for (let i = 0; i < 30 && crashed.status === 'processing'; i++) {
    await wait(500);
    crashed = await (
      await fetch(`${EDGE}/v1/generations/${crashBody.id}`, {
        headers: { authorization: `Bearer ${ws.admin_key}` },
      })
    ).json();
  }
  check(
    'a failed video is not charged and its credit comes back',
    crashed.status === 'failed' && crashed.usd === 0,
    JSON.stringify(crashed),
  );

  const video = await call('/v1/generations', {
    model: 'kling/kling-3-pro',
    input: { prompt: 'waves', duration: 6, generate_audio: false },
  });
  const videoBody = await video.json();
  const seenVideo = (await (await fetch(`${MOCK}/seen`)).json()).falQueue;
  // 6 s × round($0.112 × 1.2) = 6 × $0.1344
  check(
    'video is queued with its quote',
    video.status === 202 && videoBody.status === 'processing' && videoBody.usd === 0.8064,
    JSON.stringify(videoBody),
  );
  check(
    'video goes upstream with explicit duration and a signed webhook',
    seenVideo.input.duration === '6' &&
      seenVideo.input.generate_audio === false &&
      seenVideo.webhook.includes(`/api/hooks/fal/${ws.workspace.id}/`),
    JSON.stringify(seenVideo),
  );
  let done = videoBody;
  for (let i = 0; i < 30 && done.status === 'processing'; i++) {
    await wait(500);
    done = await (
      await fetch(`${EDGE}/v1/generations/${videoBody.id}`, {
        headers: { authorization: `Bearer ${key.key}` },
      })
    ).json();
  }
  check(
    'video finishes and is charged',
    done.status === 'succeeded' && done.output.video.url.endsWith('.mp4') && done.usd === 0.8064,
    JSON.stringify(done),
  );
  const videoReceipt = await (
    await fetch(`${EDGE}/api/r/${ws.workspace.id}/${videoBody.id}`)
  ).json();
  check(
    'video receipt counts seconds',
    videoReceipt.payload.action.kind === 'generation' &&
      videoReceipt.payload.usage.units === 6 &&
      videoReceipt.payload.usage.unit === 'second' &&
      videoReceipt.payload.cost.basis === 'units',
    JSON.stringify(videoReceipt.payload),
  );

  // 1,000,000 − 1,968 − 840 − 7,200 − 806,400 = 183,592
  const billing = await admin('GET', '/api/v1/billing');
  check(
    'balance is exact after every kind of call',
    billing.balance_usd_micros === 183_592 && billing.held_usd_micros === 0,
    JSON.stringify({ b: billing.balance_usd_micros, h: billing.held_usd_micros }),
  );
  check(
    'usage per model this month',
    billing.month.some((m) => m.model === 'kling/kling-3-pro' && m.usd_micros === 806_400),
  );
  const pricey = await call('/v1/generations', {
    model: 'kling/kling-3-pro',
    input: { prompt: 'long', duration: 10 },
  });
  check(
    'a call the credit cannot cover is refused up front',
    pricey.status === 402 && (await pricey.json()).error.type === 'temir_insufficient_credit',
  );

  // ── top-ups ──
  const small = await fetch(`${EDGE}/api/v1/billing/checkout`, {
    method: 'POST',
    headers: { authorization: `Bearer ${ws.admin_key}` },
    body: JSON.stringify({ amount_usd: 5 }),
  });
  check('top-ups below the minimum are refused', small.status === 400);
  const checkout = await admin('POST', '/api/v1/billing/checkout', { amount_usd: 25 });
  await admin('POST', '/api/v1/billing/checkout', { amount_usd: 25 });
  const seenPay = await (await fetch(`${MOCK}/seen`)).json();
  check(
    'Temir registers its payment webhook at Dodo once',
    seenPay.dodoWebhooks.length === 1 && seenPay.dodoWebhooks[0].url === `${EDGE}/api/billing/dodo`,
    JSON.stringify(seenPay.dodoWebhooks),
  );
  const status = await (
    await fetch(`${EDGE}/api/ops/status`, { headers: { authorization: `Bearer ${OPERATOR}` } })
  ).json();
  check(
    'operator status shows test mode and the webhook',
    status.payments.mode === 'test' && status.payments.webhook.id === 'whk_mock_1',
    JSON.stringify(status.payments),
  );
  check(
    'checkout is created for this workspace and amount',
    checkout.checkout_url.includes('/pay/') &&
      seenPay.dodoCheckout.metadata.temir_workspace === ws.workspace.id &&
      seenPay.dodoCheckout.product_cart[0].amount === 2500 &&
      seenPay.dodoCheckout.product_cart[0].product_id === 'pdt_mock_credit' &&
      seenPay.dodoProduct.price.pay_what_you_want === true,
    JSON.stringify(seenPay.dodoCheckout),
  );
  const refusedCheckout = await fetch(`${EDGE}/api/v1/billing/checkout`, {
    method: 'POST',
    headers: { authorization: `Bearer ${ws.admin_key}` },
    body: JSON.stringify({ amount_usd: 13 }),
  });
  const dodoRefusal = await refusedCheckout.json();
  check(
    "a checkout Dodo refuses shows Dodo's reason",
    refusedCheckout.status === 502 &&
      dodoRefusal.error.includes('Live payments need a verified business'),
    JSON.stringify(dodoRefusal),
  );
  const billingMode = await admin('GET', '/api/v1/billing');
  check('billing says payments run in test mode', billingMode.payments.mode === 'test');
  const payment = {
    payload_type: 'Payment',
    payment_id: 'pay_e2e_1',
    total_amount: 3000,
    tax: 500,
    currency: 'USD',
    metadata: seenPay.dodoCheckout.metadata,
  };
  const forged = await fetch(`${EDGE}/api/billing/dodo`, {
    method: 'POST',
    headers: {
      'webhook-id': 'x',
      'webhook-timestamp': String(Math.floor(Date.now() / 1000)),
      'webhook-signature': 'v1,AAAA',
    },
    body: '{}',
  });
  check('an unsigned payment webhook is refused', forged.status === 401);
  const paid = await signedWebhook('payment.succeeded', payment);
  await signedWebhook('payment.succeeded', payment);
  const afterPay = await admin('GET', '/api/v1/billing');
  check(
    'a paid top-up adds credit exactly once',
    paid.status === 200 && afterPay.balance_usd_micros === 25_183_592,
    afterPay.balance_usd_micros,
  );
  // A payment into a workspace nobody has opened yet: its credit totals load after the payment.
  const fresh = await (
    await fetch(`${EDGE}/api/workspaces`, {
      method: 'POST',
      body: JSON.stringify({ name: 'Fresh' }),
    })
  ).json();
  const freshPaid = await signedWebhook('payment.succeeded', {
    ...payment,
    payment_id: 'pay_e2e_fresh',
    metadata: { temir_workspace: fresh.workspace.id, temir_credit_cents: '1000' },
  });
  const freshBilling = await api(fresh.admin_key)('GET', '/api/v1/billing');
  check(
    'a first payment into an unopened workspace is credited once',
    freshPaid.status === 200 && freshBilling.balance_usd_micros === 10_000_000,
    freshBilling.balance_usd_micros,
  );
  await signedWebhook('refund.succeeded', {
    payload_type: 'Refund',
    refund_id: 'rfd_1',
    payment_id: 'pay_e2e_1',
    amount: 3000,
    currency: 'USD',
  });
  const afterRefund = await admin('GET', '/api/v1/billing');
  check(
    'a refund takes back no more than was credited',
    afterRefund.balance_usd_micros === 183_592,
    afterRefund.balance_usd_micros,
  );
  check(
    'the ledger shows top-ups and refunds',
    ['grant', 'topup', 'refund'].every((k) => afterRefund.credits.some((c) => c.kind === k)),
  );

  // ── policy, verification, operator ──
  await admin('PATCH', `/api/v1/agents/${agent.id}`, { policy: { models: ['anthropic/*'] } });
  const notAllowed = await call('/v1/chat/completions', chatReq('openai/gpt-6-luna'));
  check(
    'an agent can be limited to some models',
    notAllowed.status === 403 && (await notAllowed.json()).error.type === 'temir_model_not_allowed',
  );

  const exportText = await (
    await fetch(`${EDGE}/api/v1/export`, { headers: { authorization: `Bearer ${ws.admin_key}` } })
  ).text();
  const keys = await (await fetch(`${EDGE}/.well-known/temir-keys.json`)).json();
  const receipts = parseReceipts(exportText);
  const chain = await verifyChain(receipts, keys, { expectedPrev: null });
  check(
    `model receipts (${receipts.length}) verify as one chain`,
    chain.ok && chain.totals.usd_micros === 816_408,
    `${chain.problems.join('; ')} ${chain.totals.usd_micros}`,
  );

  const drift = await (
    await fetch(`${EDGE}/api/ops/catalog-check`, {
      headers: { authorization: `Bearer ${OPERATOR}` },
    })
  ).json();
  check(
    'catalogue check flags an upstream price rise',
    drift.drift.includes('openai/gpt-6-luna') &&
      !drift.drift.includes('anthropic/claude-haiku-5.5'),
    JSON.stringify(drift.drift),
  );
  const overview = await admin('GET', '/api/v1/overview');
  check('overview shows the credit', overview.credit.balance_usd_micros === 183_592);
  const gens = await admin('GET', '/api/v1/generations?limit=10');
  check(
    'generations are listed for the dashboard',
    gens.object === 'list' &&
      gens.data.some((g) => g.model === 'kling/kling-3-pro' && g.status === 'succeeded'),
    JSON.stringify(gens).slice(0, 200),
  );
  const other = await admin('POST', '/api/v1/agents', { name: 'other-bot' });
  const peek = await fetch(`${EDGE}/v1/generations/${videoBody.id}`, {
    headers: { authorization: `Bearer ${other.key.key}` },
  });
  check("an agent cannot read another agent's generation", peek.status === 404, peek.status);
}

main()
  .catch((error) => {
    failures += 1;
    console.error(error);
  })
  .finally(() => {
    for (const child of children) {
      try {
        process.kill(-child.pid, 'SIGTERM');
      } catch {
        child.kill('SIGTERM');
      }
    }
    console.log(failures ? `\n${failures} check(s) failed` : '\nall checks passed');
    process.exit(failures ? 1 : 0);
  });
