// A stand-in for OpenAI, Anthropic, an MCP server, and the upstreams behind the models Temir
// sells (OpenRouter, fal, Dodo Payments), for end-to-end tests and local demos.
import { createServer } from 'node:http';

const port = Number(process.env.MOCK_PORT ?? 8790);
const base = `http://localhost:${port}`;
/** Queued fal jobs: id → { done_at, webhook, input }. */
const jobs = new Map();
/** The last body each upstream received, so the test can check what Temir sent. */
const seen = { dodoWebhooks: [] };
/** Payments as the mock Dodo API reports them, set by the test: id → payment. */
const payments = new Map();
/** What the mock OpenRouter billed for each generation, for GET /generation. */
const generations = new Map();
/** What the upstreams report about Temir's own accounts, set by the test. */
const accounts = { or_usage: 0, or_limit_remaining: 50, fal_balance: 40 };
/** Alerts Temir posted to its webhook. */
seen.alerts = [];
/** The signing secret the mock Dodo hands out for webhook endpoints. */
const DODO_WEBHOOK_SECRET = process.env.MOCK_DODO_WEBHOOK_SECRET ?? 'whsec_bW9jaw==';

const TOOLS = [
  { name: 'get_issue', description: 'Read an issue', inputSchema: { type: 'object' } },
  { name: 'create_issue', description: 'Open an issue', inputSchema: { type: 'object' } },
  { name: 'delete_repo', description: 'Delete a repository', inputSchema: { type: 'object' } },
];

function readBody(req) {
  return new Promise((resolve) => {
    const chunks = [];
    req.on('data', (c) => chunks.push(c));
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
  });
}

const server = createServer(async (req, res) => {
  const url = new URL(req.url, `http://localhost:${port}`);
  const raw = await readBody(req);
  const body = raw ? JSON.parse(raw) : {};
  const json = (status, value, headers = {}) => {
    res.writeHead(status, { 'content-type': 'application/json', ...headers });
    res.end(JSON.stringify(value));
  };

  if (url.pathname === '/health') return json(200, { ok: true });
  if (url.pathname === '/seen') return json(200, seen);
  // The test says how Dodo will report a payment when Temir asks for it.
  if (url.pathname === '/fixtures/accounts' && req.method === 'POST') {
    Object.assign(accounts, body);
    return json(200, accounts);
  }
  // Temir's alert webhook (shaped like ntfy: plain text with a title header).
  if (url.pathname === '/alerts' && req.method === 'POST') {
    seen.alerts.push({ title: req.headers.title ?? null, text: raw });
    return json(200, { ok: true });
  }
  if (url.pathname === '/fixtures/dodo-payment' && req.method === 'POST') {
    payments.set(body.payment_id, body);
    return json(200, { ok: true });
  }

  // ── OpenRouter ──
  if (url.pathname === '/openrouter/models') {
    return json(200, {
      data: [
        {
          id: 'anthropic/claude-haiku-5.5',
          pricing: { prompt: '0.0000001', completion: '0.0000005' },
        },
        { id: 'openai/gpt-6-luna', pricing: { prompt: '0.0000002', completion: '0.0000005' } },
      ],
    });
  }
  if (url.pathname === '/openrouter/key') {
    if (req.headers.authorization !== 'Bearer sk-or-upstream') return json(401, {});
    return json(200, {
      data: { usage: accounts.or_usage, limit_remaining: accounts.or_limit_remaining },
    });
  }
  if (url.pathname === '/openrouter/chat/completions') {
    if (req.headers.authorization !== 'Bearer sk-or-upstream')
      return json(401, { error: { message: 'bad upstream key' } });
    seen.openrouter = body;
    const said = JSON.stringify(body.messages ?? '');
    if (body.stream) {
      // "slow" streams for seconds, so the test can hang up before the usage arrives.
      const slow = said.includes('slow');
      const id = `gen-stream-${Date.now()}`;
      if (slow)
        generations.set(id, {
          native_tokens_prompt: 3_000,
          native_tokens_completion: 700,
          total_cost: 0.0004,
        });
      res.writeHead(200, { 'content-type': 'text/event-stream' });
      for (const word of slow ? Array(40).fill('slow') : ['One', 'key,', 'many', 'models.']) {
        if (res.destroyed) return;
        res.write(
          `data: ${JSON.stringify({ id, model: body.model, choices: [{ delta: { content: `${word} ` } }] })}\n\n`,
        );
        await new Promise((r) => setTimeout(r, slow ? 250 : 10));
      }
      res.write(
        `data: ${JSON.stringify({ id, model: body.model, choices: [], usage: { prompt_tokens: 2000, completion_tokens: 1000 } })}\n\n`,
      );
      res.end('data: [DONE]\n\n');
      return;
    }
    // "slowanswer" takes a while, so the test can hang up before it comes.
    if (said.includes('slowanswer')) await new Promise((r) => setTimeout(r, 6_000));
    return json(200, {
      id: 'gen-1',
      model: body.model,
      choices: [
        { index: 0, message: { role: 'assistant', content: 'Hello from a Temir-sold model.' } },
      ],
      usage: {
        prompt_tokens: 10_000,
        completion_tokens: 2_000,
        prompt_tokens_details: { cached_tokens: 4_000 },
        // What OpenRouter billed; "cachewrite" makes it dearer than the list price.
        cost: said.includes('cachewrite') ? 0.003 : 0.00164,
      },
    });
  }
  if (url.pathname === '/openrouter/generation') {
    const stats = generations.get(url.searchParams.get('id'));
    return stats ? json(200, { data: stats }) : json(404, { error: { message: 'not found yet' } });
  }

  // ── fal: run (images) ──
  if (url.pathname.startsWith('/fal-run/')) {
    if (req.headers.authorization !== 'Key fal-upstream') return json(401, { detail: 'bad key' });
    seen.fal = { model: url.pathname.slice('/fal-run/'.length), input: body };
    if (String(body.prompt).includes('refuse')) return json(422, { detail: 'prompt was flagged' });
    if (String(body.prompt).includes('slowimage')) await new Promise((r) => setTimeout(r, 6_000));
    const n = body.num_images ?? 1;
    return json(200, {
      images: Array.from({ length: n }, (_, i) => ({
        url: `${base}/files/img-${i}.png`,
        width: 1024,
        height: 768,
        content_type: 'image/png',
      })),
      seed: 42,
    });
  }

  // ── fal: platform API (balance and prices) ──
  if (url.pathname === '/fal-api/v1/account/billing') {
    if (req.headers.authorization !== 'Key fal-upstream') return json(403, { detail: 'no' });
    return json(200, {
      username: 'temir',
      credits: { current_balance: accounts.fal_balance, currency: 'USD' },
    });
  }
  if (url.pathname === '/fal-api/v1/models/pricing') {
    // FLUX.2 [pro] got dearer upstream than the catalogue's $0.03; schnell did not move.
    return json(200, {
      prices: [
        { endpoint_id: 'fal-ai/flux/schnell', unit_price: 0.003, unit: 'image', currency: 'USD' },
        { endpoint_id: 'fal-ai/flux-2-pro', unit_price: 0.05, unit: 'image', currency: 'USD' },
      ],
    });
  }

  // ── fal: queue (video) ──
  if (url.pathname.startsWith('/fal-queue/requests/')) {
    const [, , , id, status] = url.pathname.split('/');
    const job = jobs.get(id);
    if (!job) return json(404, { detail: 'no such request' });
    const done = Date.now() >= job.done_at;
    if (status === 'status') return json(200, { status: done ? 'COMPLETED' : 'IN_PROGRESS' });
    if (!done) return json(400, { detail: 'not done' });
    if (String(job.input.prompt).includes('crash'))
      return json(500, { detail: 'upstream crashed' });
    return json(200, { video: { url: `${base}/files/${id}.mp4`, content_type: 'video/mp4' } });
  }
  if (url.pathname.startsWith('/fal-queue/')) {
    if (req.headers.authorization !== 'Key fal-upstream') return json(401, { detail: 'bad key' });
    const id = `req-${jobs.size + 1}`;
    const webhook = url.searchParams.get('fal_webhook');
    seen.falQueue = { model: url.pathname.slice('/fal-queue/'.length), input: body, webhook };
    jobs.set(id, { done_at: Date.now() + 1500, webhook, input: body });
    // Like fal, call the webhook once the job is done.
    if (webhook && !String(body.prompt).includes('nowebhook'))
      setTimeout(
        () =>
          fetch(webhook, {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({ request_id: id, status: 'OK' }),
          }).catch(() => {}),
        1700,
      );
    return json(200, {
      request_id: id,
      status_url: `${base}/fal-queue/requests/${id}/status`,
      response_url: `${base}/fal-queue/requests/${id}`,
    });
  }

  // ── Dodo Payments ──
  if (url.pathname.startsWith('/dodo/')) {
    if (req.headers.authorization !== 'Bearer dodo_test_upstream')
      return json(401, { message: 'bad key' });
    if (url.pathname === '/dodo/products' && req.method === 'POST') {
      seen.dodoProduct = body;
      return json(200, { product_id: 'pdt_mock_credit' });
    }
    if (url.pathname === '/dodo/webhooks' && req.method === 'GET') {
      return json(200, { data: seen.dodoWebhooks, done: true, iterator: null });
    }
    if (url.pathname === '/dodo/webhooks' && req.method === 'POST') {
      const hook = { id: `whk_mock_${seen.dodoWebhooks.length + 1}`, disabled: false, ...body };
      seen.dodoWebhooks.push(hook);
      return json(200, hook);
    }
    if (/^\/dodo\/webhooks\/[^/]+\/secret$/.test(url.pathname)) {
      return json(200, { secret: DODO_WEBHOOK_SECRET });
    }
    if (
      url.pathname === '/dodo/checkouts' &&
      req.method === 'POST' &&
      body.product_cart?.[0]?.amount === 1300
    ) {
      return json(422, {
        code: 'BUSINESS_NOT_VERIFIED',
        message: 'Live payments need a verified business.',
      });
    }
    if (url.pathname === '/dodo/checkouts' && req.method === 'POST') {
      seen.dodoCheckout = body;
      return json(200, { session_id: 'cks_mock', checkout_url: `${base}/pay/cks_mock` });
    }
    if (url.pathname.startsWith('/dodo/payments/')) {
      const id = url.pathname.split('/').pop();
      const fixture = payments.get(id);
      if (fixture?.answer_status) return json(fixture.answer_status, { message: 'mock outage' });
      if (fixture) return json(200, fixture);
      if (id.startsWith('pay_unknown'))
        return json(404, { code: 'NOT_FOUND', message: 'no payment' });
      return json(200, {
        payment_id: id,
        status: 'succeeded',
        total_amount: 2500,
        currency: 'USD',
        metadata: seen.dodoCheckout?.metadata ?? {},
      });
    }
  }
  if (url.pathname.startsWith('/down')) return json(503, { error: { message: 'overloaded' } });
  // What a Worker's fetch returns when the host is down or does not resolve on Cloudflare.
  if (url.pathname.startsWith('/cfdown')) return json(530, { error: { message: 'origin error' } });

  // OpenAI chat completions
  if (url.pathname.endsWith('/chat/completions')) {
    seen.chat = body;
    seen.chatCalls = (seen.chatCalls ?? 0) + 1;
    if (req.headers.authorization !== 'Bearer sk-upstream-openai')
      return json(401, { error: { message: 'bad upstream key' } });
    const words = ['Temir', 'kept', 'this', 'call', 'inside', 'budget.'];
    if (body.stream && body.messages?.[0]?.content === 'slow') {
      // Streams for seconds and never sends usage before the test hangs up.
      res.writeHead(200, { 'content-type': 'text/event-stream' });
      for (let i = 0; i < 40 && !res.destroyed; i++) {
        res.write(
          `data: ${JSON.stringify({ id: 'c2', model: body.model, choices: [{ delta: { content: 'word ' } }] })}\n\n`,
        );
        await new Promise((r) => setTimeout(r, 100));
      }
      res.end('data: [DONE]\n\n');
      return;
    }
    if (body.stream) {
      res.writeHead(200, { 'content-type': 'text/event-stream' });
      for (const word of words) {
        res.write(
          `data: ${JSON.stringify({ id: 'c1', model: body.model, choices: [{ delta: { content: `${word} ` } }] })}\n\n`,
        );
        await new Promise((r) => setTimeout(r, 15));
      }
      if (body.stream_options?.include_usage) {
        res.write(
          `data: ${JSON.stringify({ id: 'c1', choices: [], usage: { prompt_tokens: 800, completion_tokens: 120 } })}\n\n`,
        );
      }
      res.end('data: [DONE]\n\n');
      return;
    }
    return json(200, {
      id: 'chatcmpl-1',
      model: body.model,
      choices: [{ index: 0, message: { role: 'assistant', content: words.join(' ') } }],
      usage: {
        prompt_tokens: 1200,
        completion_tokens: 300,
        prompt_tokens_details: { cached_tokens: 200 },
      },
    });
  }

  // Anthropic messages
  if (url.pathname === '/v1/messages') {
    if (req.headers['x-api-key'] !== 'sk-ant-upstream')
      return json(401, { type: 'error', error: { message: 'bad key' } });
    return json(200, {
      id: 'msg_1',
      type: 'message',
      model: body.model,
      content: [{ type: 'text', text: 'Hello from the mock.' }],
      usage: {
        input_tokens: 400,
        output_tokens: 90,
        cache_read_input_tokens: 1000,
        cache_creation_input_tokens: 0,
      },
    });
  }

  // MCP (Streamable HTTP)
  if (url.pathname === '/mcp') {
    if (req.headers.authorization !== 'Bearer ghp-upstream') return json(401, { error: 'bad key' });
    if (req.method !== 'POST') return json(405, { error: 'method not allowed' });
    const session = { 'mcp-session-id': 'sess-1' };
    if (body.method === 'initialize') {
      return json(
        200,
        {
          jsonrpc: '2.0',
          id: body.id,
          result: {
            protocolVersion: '2025-06-18',
            capabilities: { tools: {} },
            serverInfo: { name: 'mock-github', version: '1' },
          },
        },
        session,
      );
    }
    if (body.method === 'tools/list') {
      res.writeHead(200, { 'content-type': 'text/event-stream', ...session });
      res.end(
        `event: message\ndata: ${JSON.stringify({ jsonrpc: '2.0', id: body.id, result: { tools: TOOLS } })}\n\n`,
      );
      return;
    }
    if (body.method === 'tools/call' && body.params.name.startsWith('get_')) {
      // Some servers answer tool calls as a one-event stream.
      res.writeHead(200, { 'content-type': 'text/event-stream', ...session });
      res.end(
        `event: message\ndata: ${JSON.stringify({ jsonrpc: '2.0', id: body.id, result: { content: [{ type: 'text', text: `ran ${body.params.name}` }] } })}\n\n`,
      );
      return;
    }
    if (body.method === 'tools/call') {
      return json(
        200,
        {
          jsonrpc: '2.0',
          id: body.id,
          result: { content: [{ type: 'text', text: `ran ${body.params.name}` }] },
        },
        session,
      );
    }
    return json(200, { jsonrpc: '2.0', id: body.id, result: {} }, session);
  }

  json(404, { error: 'mock: no such path' });
});

server.listen(port, () => console.log(`mock upstream on http://localhost:${port}`));
