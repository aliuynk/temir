// A stand-in for OpenAI, Anthropic and an MCP server, for end-to-end tests and local demos.
import { createServer } from 'node:http';

const port = Number(process.env.MOCK_PORT ?? 8790);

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
