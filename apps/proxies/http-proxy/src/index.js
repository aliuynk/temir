import Fastify from 'fastify';
import rateLimit from '@fastify/rate-limit';
import { fetch } from 'undici';
import { createRemoteJWKSet, jwtVerify } from 'jose';
import { parse } from 'node:url';

const port = Number(process.env.PORT || 4102);
const jwksUrl = process.env.RUN_TOKEN_JWKS_URL || 'http://api:4000/v1/internal/keys/jwks';
const defaultInternalToken = 'dev-internal-token';
const allowInsecureHttp = process.env.ALLOW_INSECURE_HTTP === 'true';
const maxBodyBytes = Number(process.env.MAX_BODY_BYTES || 1_000_000); // 1 MB default
const defaultTimeoutMs = Number(process.env.DEFAULT_TIMEOUT_MS || 10_000); // per request cap

function resolveInternalApiToken(serviceName) {
  const token = process.env.INTERNAL_API_TOKEN;
  const isProduction =
    (process.env.NODE_ENV || '').toLowerCase() === 'production' ||
    Boolean(process.env.KUBERNETES_SERVICE_HOST);

  if (isProduction) {
    if (!token) {
      throw new Error(
        `[${serviceName}] INTERNAL_API_TOKEN must be configured in production. Refusing to start with a development fallback.`,
      );
    }

    if (token === defaultInternalToken) {
      throw new Error(
        `[${serviceName}] INTERNAL_API_TOKEN must not be "${defaultInternalToken}" in production.`,
      );
    }

    return token;
  }

  if (!token) {
    console.warn(
      `[${serviceName}] INTERNAL_API_TOKEN is not set. Using "${defaultInternalToken}" for local development.`,
    );
    return defaultInternalToken;
  }

  return token;
}

const internalToken = resolveInternalApiToken('http-proxy');

const jwks = createRemoteJWKSet(new URL(jwksUrl), {
  headers: { 'x-temir-internal-token': internalToken },
  cooldownDuration: 5 * 60 * 1000,
});

const METHODS = ['GET', 'POST', 'PUT', 'PATCH', 'DELETE'];

function isAllowedHost(hostname, allowDomains) {
  if (!hostname) return false;
  const host = hostname.toLowerCase();
  const allow = (allowDomains || []).map((d) => d.toLowerCase());
  return allow.some((domain) => host === domain || host.endsWith(`.${domain}`));
}

async function verifyRunToken(token) {
  const { payload } = await jwtVerify(token, jwks, { audience: ['hosts', 'proxies'] });
  if (!Array.isArray(payload.allow_domains) || payload.allow_domains.length === 0) {
    throw new Error('missing_allow_domains');
  }
  return payload;
}

function validateRequest(body) {
  if (!body || typeof body !== 'object') return 'invalid_payload';
  const { url, method } = body;
  if (typeof url !== 'string') return 'url_required';
  if (typeof method !== 'string' || !METHODS.includes(method.toUpperCase()))
    return 'invalid_method';
  return null;
}

function sanitizeHeaders(headers) {
  const sanitized = {};
  if (!headers || typeof headers !== 'object') return sanitized;
  for (const [key, value] of Object.entries(headers)) {
    if (!key) continue;
    const lower = key.toLowerCase();
    if (lower.startsWith('x-temir-')) continue; // never forward internal headers
    sanitized[key] = value;
  }
  return sanitized;
}

async function performRequest({ url, method, headers, body, timeoutMs }) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      method,
      headers,
      body,
      signal: controller.signal,
    });
    const buf = await res.arrayBuffer();
    const truncated = buf.byteLength > maxBodyBytes ? buf.slice(0, maxBodyBytes) : buf;
    const decoded = new TextDecoder().decode(truncated);
    const responseHeaders = {};
    for (const [k, v] of res.headers) {
      responseHeaders[k] = v;
    }
    return {
      status: res.status,
      headers: responseHeaders,
      body: decoded,
      truncated: buf.byteLength > truncated.byteLength,
    };
  } finally {
    clearTimeout(timeout);
  }
}

const app = Fastify({ logger: true });
await app.register(rateLimit, { max: 120, timeWindow: '1 minute' });

app.post('/invoke', async (request, reply) => {
  const runToken = request.headers['x-temir-run-token'];
  const presentedInternal =
    request.headers['x-temir-internal-token'] || request.headers['x-internal-token'];

  if (!runToken && presentedInternal !== internalToken) {
    return reply.code(401).send({ error: 'missing_run_token' });
  }

  let tokenClaims;
  if (runToken) {
    try {
      tokenClaims = await verifyRunToken(Array.isArray(runToken) ? runToken[0] : runToken);
    } catch (err) {
      request.log.warn({ err }, 'Run token verification failed');
      return reply.code(401).send({ error: err.message || 'invalid_run_token' });
    }
  }

  const validationError = validateRequest(request.body);
  if (validationError) {
    return reply.code(400).send({ error: validationError });
  }

  const target = parse(request.body.url);
  if (!target.hostname || !target.protocol) {
    return reply.code(400).send({ error: 'invalid_url' });
  }
  if (target.protocol !== 'https:' && !allowInsecureHttp) {
    return reply.code(400).send({ error: 'https_required' });
  }

  if (tokenClaims && !isAllowedHost(target.hostname, tokenClaims.allow_domains)) {
    return reply.code(403).send({ error: 'domain_not_allowed', host: target.hostname });
  }

  const sanitizedHeaders = sanitizeHeaders(request.body.headers);
  let bodyBuffer;
  if (request.body.body !== undefined && request.body.body !== null) {
    if (typeof request.body.body === 'string') {
      bodyBuffer = Buffer.from(request.body.body, 'utf8');
    } else if (request.body.body instanceof Uint8Array) {
      bodyBuffer = Buffer.from(request.body.body);
    } else if (typeof request.body.body === 'object') {
      bodyBuffer = Buffer.from(JSON.stringify(request.body.body), 'utf8');
      sanitizedHeaders['content-type'] = sanitizedHeaders['content-type'] || 'application/json';
    } else {
      return reply.code(400).send({ error: 'unsupported_body' });
    }

    if (bodyBuffer.byteLength > maxBodyBytes) {
      return reply.code(413).send({ error: 'body_too_large' });
    }
  }

  const timeoutMs = Math.min(
    request.body.timeout_ms || defaultTimeoutMs,
    tokenClaims?.max_duration_ms || defaultTimeoutMs,
  );

  try {
    const result = await performRequest({
      url: request.body.url,
      method: request.body.method.toUpperCase(),
      headers: sanitizedHeaders,
      body: bodyBuffer,
      timeoutMs,
    });
    return reply.code(200).send({
      status: result.status,
      headers: result.headers,
      body: result.body,
      truncated: result.truncated,
    });
  } catch (err) {
    if (err.name === 'AbortError') {
      return reply.code(504).send({ error: 'timeout' });
    }
    request.log.error({ err }, 'proxy_request_failed');
    return reply.code(502).send({ error: 'upstream_failed', message: err.message });
  }
});

app.listen({ port, host: '0.0.0.0' }).then(() => {
  app.log.info(`HTTP proxy listening on ${port}`);
});
