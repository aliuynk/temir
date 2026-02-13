import rateLimit from '@fastify/rate-limit';
import Fastify, { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { fetch } from 'undici';
import { z } from 'zod';

const port = Number(process.env.PORT || 4103);
const apiBaseUrl = process.env.TEMIR_API_BASE_URL || 'http://api:4000';
const sharedSecret = process.env.MCP_SHARED_SECRET || '';

const rateLimitMax = Number(process.env.RATE_LIMIT_MAX || 120);
const rateLimitWindowSeconds = Number(process.env.RATE_LIMIT_WINDOW_SECONDS || 60);

// Define basic schemas for validation even if we don't fully parse yet
const GatewayErrorSchema = z.object({
  error: z.string(),
  status: z.number().optional(),
});

function requireGatewaySecret(request: FastifyRequest, reply: FastifyReply): boolean {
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

const app: FastifyInstance = Fastify({ logger: true });

// Register plugins
await app.register(rateLimit, {
  max: rateLimitMax,
  timeWindow: rateLimitWindowSeconds * 1000, // fastify-rate-limit uses ms or string, check version. v10 usually allows number as ms. Correcting to ms.
});

app.get('/health', async () => ({ ok: true, service: 'temir-mcp-gateway' }));

// Helper to handle upstream errors
const sendUpstreamError = (reply: FastifyReply, status: number, error: string, log?: object) => {
  if (log) checkLog(log);
  return reply.code(status).send({ error });
};

// Check log is just a placeholder to use the var if needed, mostly used in catch
const checkLog = (l: any) => l;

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

    // We could validate the response against Protocol here if we wanted strong typing on the way out
    // const tools = await res.json();
    // return reply.send(tools);

    // For now, streaming/passing through is efficient
    return reply.send(await res.json());
  } catch (err) {
    request.log.error({ err }, 'mcp_tools_fetch_error');
    return reply.code(502).send({ error: 'upstream_error' });
  }
});

app.post<{ Params: { toolId: string } }>('/mcp/tools/:toolId/call', async (request, reply) => {
  if (!requireGatewaySecret(request, reply)) return;

  try {
    const toolId = request.params.toolId;
    // Validate toolId using Zod if needed
    // NonEmptyStringSchema.parse(toolId);

    const res = await fetch(
      new URL(`/v1/mcp/tools/${encodeURIComponent(toolId)}/call`, apiBaseUrl),
      {
        method: 'POST',
        headers: {
          authorization: request.headers.authorization ?? '',
          'content-type': 'application/json',
        },
        body: JSON.stringify(request.body ?? {}),
      },
    );

    const raw = await res.text();
    const contentType = res.headers.get('content-type') ?? 'application/json';
    reply.header('content-type', contentType);

    if (!res.ok) {
      request.log.warn({ status: res.status, body: raw }, 'mcp_tool_call_upstream_failed');
      const payload = raw ? safeJson(raw) : { error: 'upstream_failed' };
      return reply.code(res.status).send(payload);
    }

    return reply.code(res.status).send(raw ? safeJson(raw) : {});
  } catch (err) {
    request.log.error({ err }, 'mcp_tool_call_upstream_error');
    return reply.code(502).send({ error: 'upstream_error' });
  }
});

app.get<{ Params: { runId: string } }>('/mcp/runs/:runId', async (request, reply) => {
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

function safeJson(value: string): any {
  try {
    return JSON.parse(value);
  } catch {
    return { raw: value };
  }
}

const start = async () => {
  try {
    await app.listen({ port, host: '0.0.0.0' });
    app.log.info(`MCP gateway listening on ${port}`);
  } catch (err) {
    app.log.error(err);
    process.exit(1);
  }
};

start();
