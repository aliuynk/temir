#!/usr/bin/env node
// Smoke test for a live Temir deployment. It creates a throwaway workspace and drives it end to
// end against public upstreams: httpbin.org for plain HTTP, an unreachable host for failover and
// DeepWiki's public MCP server for tool calls. Then it verifies the receipt chain with the
// published key, exactly as a customer would.
//
//   node scripts/smoke.mjs https://temir.ai
//
// Each run creates one workspace named "Smoke test …" and archives its agent at the end.
// Sign-ups are rate limited to a few a minute per address, so do not loop this.
import {
  parseReceipts,
  verifyChain,
  verifyCheckpoint,
  verifyReceipt,
} from '../packages/receipt/dist/index.js';

const BASE = (process.argv[2] ?? 'https://temir.ai').replace(/\/+$/, '');
let failures = 0;
let warnings = 0;

function check(name, ok, detail = '') {
  if (!ok) failures += 1;
  console.log(`  ${ok ? '✓' : '✗'} ${name}${ok || !detail ? '' : `  (${detail})`}`);
}
function warn(name, detail = '') {
  warnings += 1;
  console.log(`  ! ${name}${detail ? `  (${detail})` : ''}`);
}

async function json(res) {
  const text = await res.text();
  try {
    return text ? JSON.parse(text) : null;
  } catch {
    return { raw: text };
  }
}

/** MCP over Streamable HTTP answers with JSON or with server-sent events. */
async function mcpBody(res) {
  const text = await res.text();
  if ((res.headers.get('content-type') ?? '').includes('text/event-stream')) {
    const data = text
      .split('\n')
      .filter((line) => line.startsWith('data:'))
      .map((line) => line.slice(5).trim())
      .filter(Boolean);
    return data.length ? JSON.parse(data.at(-1)) : null;
  }
  return text ? JSON.parse(text) : null;
}

async function main() {
  console.log(`Temir smoke test against ${BASE}\n`);

  // ── the site ──
  const health = await json(await fetch(`${BASE}/api/health`));
  check('health is ok', health?.ok === true, JSON.stringify(health));
  check('issuer is this site', health?.issuer === BASE, health?.issuer);
  check(
    'production keys in use',
    health?.dev_signing_key === false && health?.dev_master_key === false,
  );
  check(
    'health names the live version',
    typeof health?.version?.id === 'string',
    JSON.stringify(health?.version),
  );
  for (const path of [
    '/',
    '/verify',
    '/start',
    '/signin',
    '/models',
    '/demo',
    '/r/wAAAAAAAAAAA/rcpt_x',
  ]) {
    const res = await fetch(`${BASE}${path}`);
    const html = await res.text();
    check(`page ${path}`, res.status === 200 && html.includes('<div id="root">'), res.status);
  }
  for (const path of ['/robots.txt', '/sitemap.xml', '/og.png', '/favicon.svg']) {
    const res = await fetch(`${BASE}${path}`);
    const type = res.headers.get('content-type') ?? '';
    check(
      `file ${path}`,
      res.status === 200 && !type.includes('text/html'),
      `${res.status} ${type}`,
    );
  }
  const home = await fetch(`${BASE}/`);
  check(
    'security headers on pages',
    (home.headers.get('content-security-policy') ?? '').includes("default-src 'self'") &&
      home.headers.get('x-frame-options') === 'DENY',
  );
  const models = await json(await fetch(`${BASE}/v1/models`));
  check(
    'model catalogue published',
    models?.object === 'list' && models.data.length >= 15,
    `${models?.data?.length} models`,
  );
  const keys = await json(await fetch(`${BASE}/.well-known/temir-keys.json`));
  check(
    'public key published',
    keys?.keys?.[0]?.kid === health?.kid && keys.keys[0].crv === 'Ed25519',
  );

  // ── a workspace ──
  const signup = await fetch(`${BASE}/api/workspaces`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ name: `Smoke test ${new Date().toISOString().slice(0, 16)}` }),
  });
  const created = await json(signup);
  check('workspace created', signup.status === 201 && /^tma_/.test(created?.admin_key ?? ''));
  if (signup.status !== 201)
    throw new Error(`cannot continue without a workspace: ${signup.status}`);
  const ws = created.workspace.id;
  const admin = async (method, path, body) => {
    const res = await fetch(`${BASE}${path}`, {
      method,
      headers: { authorization: `Bearer ${created.admin_key}`, 'content-type': 'application/json' },
      body: body ? JSON.stringify(body) : undefined,
    });
    const out = await json(res);
    if (!res.ok) throw new Error(`${method} ${path} → ${res.status} ${JSON.stringify(out)}`);
    return out;
  };

  await admin('POST', '/api/v1/routes', {
    id: 'echo',
    kind: 'http',
    base_url: 'https://httpbin.org',
    config: { label: 'httpbin', per_call_usd_micros: 1000 },
  });
  await admin('POST', '/api/v1/routes', {
    id: 'echo-down',
    kind: 'http',
    base_url: 'https://temir-smoke-down.invalid',
    config: { label: 'unreachable', per_call_usd_micros: 1000, fallback: ['echo'] },
  });
  await admin('POST', '/api/v1/routes', {
    id: 'deepwiki',
    kind: 'mcp',
    base_url: 'https://mcp.deepwiki.com/mcp',
    config: { label: 'DeepWiki', per_call_usd_micros: 500 },
  });
  const { agent, key } = await admin('POST', '/api/v1/agents', {
    name: 'smoke-bot',
    policy: { daily_usd_micros: 6000, tools: ['deepwiki:read_wiki_structure'] },
  });
  check('agent and key created', Boolean(agent?.id) && /^tmr_/.test(key?.key ?? ''));
  const auth = { authorization: `Bearer ${key.key}`, 'content-type': 'application/json' };

  // ── plain HTTP through the proxy ──
  const echo = await fetch(`${BASE}/p/echo/anything?from=temir`, {
    method: 'POST',
    headers: auth,
    body: JSON.stringify({ hello: 'temir' }),
  });
  const echoBody = await json(echo);
  const echoId = echo.headers.get('temir-receipt-id');
  check(
    'HTTP call passes through',
    echo.status === 200 && echoBody?.json?.hello === 'temir',
    echo.status,
  );
  check(
    'agent key is not sent upstream',
    !JSON.stringify(echoBody?.headers ?? {}).includes(key.key),
  );
  check(
    'cost header',
    echo.headers.get('temir-cost-usd') === '0.001000',
    echo.headers.get('temir-cost-usd'),
  );
  check('receipt id header', /^rcpt_/.test(echoId ?? ''));

  // ── failover ──
  const fo = await fetch(`${BASE}/p/echo-down/anything`, {
    method: 'POST',
    headers: auth,
    body: '{}',
  });
  await fo.text();
  const foReceipt = await admin('GET', `/api/v1/receipts/${fo.headers.get('temir-receipt-id')}`);
  check(
    'failover serves from the backup',
    fo.status === 200 && foReceipt.payload.outcome?.failover === true,
    JSON.stringify(foReceipt.payload.outcome?.attempts),
  );

  // ── MCP ──
  const mcpHeaders = { ...auth, accept: 'application/json, text/event-stream' };
  const init = await fetch(`${BASE}/mcp/deepwiki`, {
    method: 'POST',
    headers: mcpHeaders,
    body: JSON.stringify({
      jsonrpc: '2.0',
      id: 1,
      method: 'initialize',
      params: {
        protocolVersion: '2025-06-18',
        capabilities: {},
        clientInfo: { name: 'temir-smoke', version: '1' },
      },
    }),
  });
  if (init.status !== 200) {
    warn('DeepWiki MCP unreachable, MCP checks skipped', `${init.status}`);
  } else {
    await mcpBody(init);
    const session = init.headers.get('mcp-session-id');
    const withSession = session ? { ...mcpHeaders, 'mcp-session-id': session } : mcpHeaders;
    await fetch(`${BASE}/mcp/deepwiki`, {
      method: 'POST',
      headers: withSession,
      body: JSON.stringify({ jsonrpc: '2.0', method: 'notifications/initialized' }),
    }).then((r) => r.text());
    const list = await mcpBody(
      await fetch(`${BASE}/mcp/deepwiki`, {
        method: 'POST',
        headers: withSession,
        body: JSON.stringify({ jsonrpc: '2.0', id: 2, method: 'tools/list' }),
      }),
    );
    const names = (list?.result?.tools ?? []).map((t) => t.name);
    check(
      'tools/list shows only allowed tools',
      names.join(',') === 'read_wiki_structure',
      names.join(','),
    );
    const call = await fetch(`${BASE}/mcp/deepwiki`, {
      method: 'POST',
      headers: withSession,
      body: JSON.stringify({
        jsonrpc: '2.0',
        id: 3,
        method: 'tools/call',
        params: { name: 'read_wiki_structure', arguments: { repoName: 'facebook/react' } },
      }),
    });
    const callBody = await mcpBody(call);
    check(
      'allowed tool call runs and is priced',
      call.status === 200 &&
        callBody?.result &&
        !callBody.result.isError &&
        call.headers.get('temir-cost-usd') === '0.000500',
      `${call.status} ${call.headers.get('temir-cost-usd')}`,
    );
    const blocked = await mcpBody(
      await fetch(`${BASE}/mcp/deepwiki`, {
        method: 'POST',
        headers: withSession,
        body: JSON.stringify({
          jsonrpc: '2.0',
          id: 4,
          method: 'tools/call',
          params: {
            name: 'ask_question',
            arguments: { repoName: 'facebook/react', question: 'hi' },
          },
        }),
      }),
    );
    check(
      'disallowed tool call is refused',
      blocked?.result?.isError === true &&
        blocked.result._meta?.temir?.reason === 'tool_not_allowed',
    );
  }

  // ── budget ──
  let stopped = null;
  for (let i = 0; i < 8 && !stopped; i++) {
    const res = await fetch(`${BASE}/p/echo/anything`, {
      method: 'POST',
      headers: auth,
      body: '{}',
    });
    const body = await json(res);
    if (res.status === 402) stopped = body;
  }
  check(
    'budget stops calls with 402',
    stopped?.error?.type === 'temir_budget_exceeded',
    JSON.stringify(stopped),
  );

  // ── dashboard numbers ──
  const overview = await admin('GET', '/api/v1/overview');
  check(
    'overview counts calls, denials and the failover',
    overview.today.calls >= 4 && overview.today.denied >= 1 && overview.today.failovers === 1,
    JSON.stringify(overview.today),
  );
  check('month includes today', overview.month.usd_micros === overview.today.usd_micros);

  // ── receipts ──
  const pub = await fetch(`${BASE}/api/r/${ws}/${echoId}`);
  const pubReceipt = await json(pub);
  check(
    'public receipt verifies with the published key',
    pub.status === 200 && (await verifyReceipt(pubReceipt, keys)).ok,
  );
  const exported = await fetch(`${BASE}/api/v1/export`, {
    headers: { authorization: `Bearer ${created.admin_key}` },
  });
  const receipts = parseReceipts(await exported.text());
  const chain = await verifyChain(receipts, keys, { expectedPrev: null });
  check(
    `exported chain of ${receipts.length} receipts verifies`,
    chain.ok,
    chain.problems.join('; '),
  );
  const checkpoint = await admin('GET', '/api/v1/checkpoint');
  const cp = await verifyCheckpoint(checkpoint, keys, chain);
  check('checkpoint matches the chain', cp.ok, cp.problems.join('; '));

  // ── tidy up ──
  await admin('DELETE', `/api/v1/agents/${agent.id}`);
  const after = await fetch(`${BASE}/p/echo/anything`, {
    method: 'POST',
    headers: auth,
    body: '{}',
  });
  check('archived agent key stops working', after.status === 401, after.status);
  console.log(`\nworkspace ${ws} (agent archived)`);
}

main()
  .catch((error) => {
    failures += 1;
    console.error(error);
  })
  .finally(() => {
    console.log(
      failures
        ? `\n${failures} check(s) failed${warnings ? `, ${warnings} warning(s)` : ''}`
        : `\nall checks passed${warnings ? ` (${warnings} warning(s))` : ''}`,
    );
    process.exit(failures ? 1 : 0);
  });
