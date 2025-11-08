import Fastify from 'fastify';
import rateLimit from '@fastify/rate-limit';
import { fetch } from 'undici';

const app = Fastify({ logger: true });
await app.register(rateLimit, { max: 60, timeWindow: '1 minute' });

app.all('/*', async (request, reply) => {
  // Placeholder: verify Run Token and enforce policy here
  const target = request.headers['x-slack-url'];
  if (!target || typeof target !== 'string') {
    return reply.code(400).send({ error: 'missing x-slack-url' });
  }
  const res = await fetch(target, {
    method: request.method,
    headers: request.headers,
    body: request.raw,
  });
  reply.code(res.status);
  for (const [k, v] of res.headers) reply.header(k, v);
  reply.send(await res.arrayBuffer());
});

const port = Number(process.env.PORT || 4101);
app.listen({ port, host: '0.0.0.0' });


