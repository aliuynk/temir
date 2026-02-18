import Fastify from 'fastify';
import rateLimit from '@fastify/rate-limit';
import { fetch } from 'undici';
import { createRemoteJWKSet, jwtVerify } from 'jose';
import { parse } from 'node:url';

const jwksUrl = process.env.RUN_TOKEN_JWKS_URL || 'http://api:4000/v1/internal/keys/jwks';
const defaultInternalToken = 'dev-internal-token';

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

const internalToken = resolveInternalApiToken('slack-proxy');
const jwks = createRemoteJWKSet(new URL(jwksUrl), {
  headers: { 'x-temir-internal-token': internalToken },
  cooldownDuration: 5 * 60 * 1000,
});

const slackDomains = [
  'slack.com',
  'files.slack.com',
  'hooks.slack.com',
  'slack-edge.com',
  'slack-msgs.com',
];

function isAllowedHost(hostname, allowDomains) {
  if (!hostname) return false;
  const host = hostname.toLowerCase();
  const allow = (allowDomains || []).map((d) => d.toLowerCase());
  return allow.some((domain) => host === domain || host.endsWith(`.${domain}`));
}

function isSafeSlackTarget(urlString, allowDomains) {
  const parsed = parse(urlString);
  if (!parsed.hostname || (parsed.protocol !== 'https:' && parsed.protocol !== 'http:')) {
    return { ok: false, reason: 'invalid_target' };
  }
  const host = parsed.hostname.toLowerCase();
  const inSlackList = slackDomains.some((d) => host === d || host.endsWith(`.${d}`));
  const inAllowList = !allowDomains?.length || isAllowedHost(host, allowDomains);

  if (!inSlackList) return { ok: false, reason: 'target_not_slack' };
  if (!inAllowList) return { ok: false, reason: 'target_not_allowed_by_token' };
  return { ok: true };
}

async function verifyRunToken(token) {
  const { payload } = await jwtVerify(token, jwks, {
    audience: ['hosts', 'proxies'],
  });

  if (!payload.allow_connectors?.includes('slack')) {
    throw new Error('connector_not_allowed');
  }
  return payload;
}

const app = Fastify({ logger: true });
await app.register(rateLimit, { max: 60, timeWindow: '1 minute' });

app.all('/*', async (request, reply) => {
  const runToken = request.headers['x-temir-run-token'];
  const target = request.headers['x-slack-url'];
  const presentedInternal =
    request.headers['x-temir-internal-token'] || request.headers['x-internal-token'];

  if (!runToken && presentedInternal !== internalToken) {
    return reply.code(401).send({ error: 'missing run token' });
  }

  let tokenClaims;
  if (runToken) {
    try {
      tokenClaims = await verifyRunToken(Array.isArray(runToken) ? runToken[0] : runToken);
    } catch (err) {
      request.log.warn({ err }, 'Run token verification failed');
      return reply.code(401).send({ error: 'invalid run token' });
    }
  }

  if (!target || typeof target !== 'string') {
    return reply.code(400).send({ error: 'missing x-slack-url' });
  }

  const safety = isSafeSlackTarget(target, tokenClaims?.allow_domains || []);
  if (!safety.ok) {
    return reply.code(403).send({ error: safety.reason });
  }

  // Avoid leaking internal headers to Slack.
  const forwardHeaders = {};
  for (const [key, value] of Object.entries(request.headers)) {
    const lower = key.toLowerCase();
    if (
      lower === 'x-temir-run-token' ||
      lower === 'x-temir-internal-token' ||
      lower === 'x-internal-token'
    ) {
      continue;
    }
    forwardHeaders[key] = value;
  }

  const res = await fetch(target, {
    method: request.method,
    headers: forwardHeaders,
    body: request.raw,
  });
  reply.code(res.status);
  for (const [k, v] of res.headers) reply.header(k, v);
  reply.send(await res.arrayBuffer());
});

const port = Number(process.env.PORT || 4101);
app.listen({ port, host: '0.0.0.0' });
