import Fastify from 'fastify';
import rateLimit from '@fastify/rate-limit';
import { fetch } from 'undici';

const port = Number(process.env.PORT || 4103);
const apiBaseUrl = process.env.TEMIR_API_BASE_URL || 'http://api:4000';
const sharedSecret = process.env.MCP_SHARED_SECRET || '';

const rateLimitMax = Number(process.env.RATE_LIMIT_MAX || 120);
const rateLimitWindowSeconds = Number(process.env.RATE_LIMIT_WINDOW_SECONDS || 60);

function requireGatewaySecret(request, reply) {
  if (!sharedSecret) return true;

  const header =
    request.headers['x-temir-mcp-gateway-secret'] ?? request.headers['x-mcp-gateway-secret'];
  if (!header || typeof header !== 'string') {
    reply.code(401).send({ error: 'missing_gateway_secret' });
    return false;
  }
  if (header !== sharedSecret) {
    reply.code(401).send({ error: 'invalid_gateway_secret' });
    return false;
  }
  return true;
}

const app = Fastify({ logger: true });
await app.register(rateLimit, { max: rateLimitMax, timeWindow: `${rateLimitWindowSeconds} seconds` });

app.get('/health', async () => ({ ok: true, service: 'temir-mcp-gateway' }));

app.get('/mcp/tools', async (request, reply) => {
  if (!requireGatewaySecret(request, reply)) return;

  try {
    const res = await fetch(new URL('/v1/mcp/tools', apiBaseUrl), {
      headers: {
        authorization: request.headers.authorization ?? '',
      },
    });
    if (!res.ok) {
      request.log.warn({ status: res.status }, 'mcp_tools_fetch_failed');
      return reply.code(502).send({ error: 'upstream_failed', status: res.status });
    }

    return reply.send(await res.json());
  } catch (err) {
    request.log.error({ err }, 'mcp_tools_fetch_error');
    return reply.code(502).send({ error: 'upstream_error' });
  }
});

app.post('/mcp/tools/:toolId/call', async (request, reply) => {
  if (!requireGatewaySecret(request, reply)) return;

  try {
    const toolId = request.params.toolId;
    const res = await fetch(new URL(`/v1/mcp/tools/${encodeURIComponent(toolId)}/call`, apiBaseUrl), {
      method: 'POST',
      headers: {
        authorization: request.headers.authorization ?? '',
        'content-type': 'application/json',
      },
      body: JSON.stringify(request.body ?? {}),
    });

    const raw = await res.text();
    const contentType = res.headers.get('content-type') ?? 'application/json';
    reply.header('content-type', contentType);

    if (!res.ok) {
      request.log.warn({ status: res.status, body: raw }, 'mcp_tool_call_upstream_failed');
      return reply.code(res.status).send(raw ? safeJson(raw) : { error: 'upstream_failed' });
    }

    return reply.code(res.status).send(raw ? safeJson(raw) : {});
  } catch (err) {
    request.log.error({ err }, 'mcp_tool_call_upstream_error');
    return reply.code(502).send({ error: 'upstream_error' });
  }
});

app.get('/mcp/runs/:runId', async (request, reply) => {
  if (!requireGatewaySecret(request, reply)) return;

  try {
    const runId = request.params.runId;
    const res = await fetch(new URL(`/v1/mcp/runs/${encodeURIComponent(runId)}`, apiBaseUrl), {
      headers: {
        authorization: request.headers.authorization ?? '',
      },
    });

    const raw = await res.text();
    const contentType = res.headers.get('content-type') ?? 'application/json';
    reply.header('content-type', contentType);

    if (!res.ok) {
      request.log.warn({ status: res.status, body: raw }, 'mcp_run_get_upstream_failed');
      return reply.code(res.status).send(raw ? safeJson(raw) : { error: 'upstream_failed' });
    }

    return reply.code(res.status).send(raw ? safeJson(raw) : {});
  } catch (err) {
    request.log.error({ err }, 'mcp_run_get_upstream_error');
    return reply.code(502).send({ error: 'upstream_error' });
  }
});

function safeJson(value) {
  try {
    return JSON.parse(value);
  } catch {
    return { raw: value };
  }
}

app.listen({ port, host: '0.0.0.0' }).then(() => {
  app.log.info(`MCP gateway listening on ${port}`);
});
