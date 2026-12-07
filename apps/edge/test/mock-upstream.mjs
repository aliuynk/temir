// A stand-in for OpenAI, Anthropic, an MCP server, and the upstreams behind the models Temir
// sells (OpenRouter, fal, Dodo Payments), for end-to-end tests and local demos.
import { createServer } from 'node:http';

const port = Number(process.env.MOCK_PORT ?? 8790);
const base = `http://localhost:${port}`;
/** Queued fal jobs: id → { done_at, webhook, input }. */
const jobs = new Map();
/** The last body each upstream received, so the test can check what Temir sent. */
const seen = { dodoWebhooks: [] };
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
  if (url.pathname === '/openrouter/chat/completions') {
    if (req.headers.authorization !== 'Bearer sk-or-upstream')
      return json(401, { error: { message: 'bad upstream key' } });
    seen.openrouter = body;
    if (body.stream) {
      res.writeHead(200, { 'content-type': 'text/event-stream' });
      for (const word of ['One', 'key,', 'many', 'models.']) {
        res.write(
          `data: ${JSON.stringify({ id: 'or1', model: body.model, choices: [{ delta: { content: `${word} ` } }] })}\n\n`,
        );
        await new Promise((r) => setTimeout(r, 10));
      }
      res.write(
        `data: ${JSON.stringify({ id: 'or1', model: body.model, choices: [], usage: { prompt_tokens: 2000, completion_tokens: 1000 } })}\n\n`,
      );
      res.end('data: [DONE]\n\n');
      return;
    }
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
        cost: 0.0019,
      },
    });
  }

  // ── fal: run (images) ──
  if (url.pathname.startsWith('/fal-run/')) {
    if (req.headers.authorization !== 'Key fal-upstream') return json(401, { detail: 'bad key' });
    seen.fal = { model: url.pathname.slice('/fal-run/'.length), input: body };
    if (String(body.prompt).includes('refuse')) return json(422, { detail: 'prompt was flagged' });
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
      return json(200, {
        payment_id: url.pathname.split('/').pop(),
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
    if (req.headers.authorization !== 'Bearer sk-upstream-openai')
      return json(401, { error: { message: 'bad upstream key' } });
    const words = ['Temir', 'kept', 'this', 'call', 'inside', 'budget.'];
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
