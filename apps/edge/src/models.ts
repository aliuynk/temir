import { canonicalize, sha256 } from 'temir-receipt';
import type { Hono } from 'hono';

import {
  CATALOG_CHECKED_AT,
  DEFAULT_MAX_OUTPUT,
  findModel,
  inputTokenBound,
  MARKUP_BPS,
  publicCatalog,
  type MediaModel,
  type TextModel,
} from './catalog';
import type { Env } from './env';
import {
  agentKey,
  denied,
  errorJson,
  issuerOf,
  meterStream,
  outcomeOf,
  parseJson,
  PUBLIC_CORS,
  readBody,
  temirHeaders,
  workspace,
  type C,
} from './http';
import { keyFromHeaders, parseKey } from './ids';
import { managedGate, stopped } from './gate';
import { usingDevMasterKey } from './secrets';
import { MAX_TOPUP_USD, MIN_TOPUP_USD, paymentsReady } from './payments';
import { downstreamHeaders, forward, isStream } from './proxy';
import type { Grant, SettleInput, SettleResult } from './types';
import {
  falRun,
  falSubmit,
  hookToken,
  openRouterBody,
  openRouterGeneration,
  openRouterRoute,
  renameModel,
  upstreamReady,
  type FalOutcome,
} from './upstream';
import { usageFromJson } from './usage';

/**
 * One Temir key, one balance, many models: an OpenAI-compatible chat endpoint for text and
 * a generations endpoint for images and video. Every call is checked against the agent's
 * policy and budget and the workspace's credit, and gets a signed receipt like any other.
 */
export function modelRoutes(app: Hono<{ Bindings: Env }>) {
  app.get('/v1/models', async (c) => {
    const controls = await managedGate(c.env);
    const models = publicCatalog(upstreamReady(c.env), (id) => !!stopped(controls, id));
    return c.json(
      {
        object: 'list',
        data: models.map((m) => ({ object: 'model', owned_by: m.vendor, ...m })),
      },
      200,
      PUBLIC_CORS,
    );
  });

  app.get('/api/catalog', async (c) => {
    const controls = await managedGate(c.env);
    return c.json(
      {
        checked_at: CATALOG_CHECKED_AT,
        markup_bps: MARKUP_BPS,
        base_url: `${issuerOf(c)}/v1`,
        payments: {
          enabled: paymentsReady(c.env),
          min_usd: MIN_TOPUP_USD,
          max_usd: MAX_TOPUP_USD,
        },
        models: publicCatalog(upstreamReady(c.env), (id) => !!stopped(controls, id)),
      },
      200,
      PUBLIC_CORS,
    );
  });

  app.post('/v1/chat/completions', chatCompletions);
  app.post('/v1/generations', createGeneration);
  app.get('/v1/generations/:id', getGeneration);

  // fal calls this when a queued job finishes. It proves nothing by itself: Temir then asks
  // fal for the result with its own key.
  app.post('/api/hooks/fal/:ws/:id', async (c) => {
    const ws = c.req.param('ws');
    const id = c.req.param('id');
    if (!/^w[0-9A-Za-z]{11}$/.test(ws) || !/^rcpt_[0-9A-Za-z]{22}$/.test(id))
      return c.json({ ok: false }, 404);
    if (c.req.query('t') !== (await hookToken(c.env.TEMIR_MASTER_KEY, ws, id)))
      return c.json({ ok: false }, 403);
    c.executionCtx.waitUntil(workspace(c.env, ws).poke(id));
    return c.json({ ok: true });
  });
}

function unauthorized() {
  return errorJson(401, 'temir_unauthorized', 'Send your Temir agent key (tmr_…) as the API key.');
}

function unknownModel(id: unknown, kind: 'text' | 'media') {
  const ids = publicCatalog({ openrouter: true, fal: true })
    .filter((m) => (kind === 'text' ? m.kind === 'text' : m.kind !== 'text'))
    .map((m) => m.id);
  return errorJson(
    404,
    'temir_unknown_model',
    `Temir does not sell a ${kind === 'text' ? 'text' : 'image or video'} model named ${JSON.stringify(id ?? null)}. Available: ${ids.join(', ')}. See GET /v1/models.`,
  );
}

function unavailable(what: string) {
  return errorJson(
    503,
    'temir_model_unavailable',
    `Temir has not switched on its ${what} models on this instance yet. Bring your own provider key under Providers in the meantime.`,
  );
}

/** JSON answer without Hono's type inference, which cannot follow the recursive Json type. */
const reply = (value: unknown, status: number, headers: Record<string, string> = {}) =>
  new Response(JSON.stringify(value), {
    status,
    headers: { 'content-type': 'application/json', ...headers },
  });

const balanceHeader = (settled: SettleResult): Record<string, string> =>
  settled.balance_usd_micros === undefined
    ? {}
    : { 'temir-balance-usd': (settled.balance_usd_micros / 1e6).toFixed(6) };

/**
 * How long Temir waits for the upstream after the client hangs up before it charges the call
 * its hold. The Worker gets 30 seconds after a hang-up; the receipt must be written within them.
 */
export const HANGUP_GRACE = 20_000;

/** True the first time it is called: a call is settled once, by whichever path gets there first. */
function once(): () => boolean {
  let taken = false;
  return () => (taken ? false : (taken = true));
}

/**
 * Run `act` HANGUP_GRACE after the client hangs up. The upstream does not stop when the client
 * leaves (OpenRouter bills a non-streamed call in full, fal finishes its image), so a call the
 * upstream has not answered by then is charged its hold rather than left unbilled.
 */
function onHangUp(c: C, act: () => Promise<unknown> | null) {
  const signal = c.req.raw.signal as AbortSignal | undefined;
  const arm = () => {
    setTimeout(
      () => {
        const done = act();
        if (done)
          c.executionCtx.waitUntil(
            done.catch((e: unknown) => console.error('hang-up settle failed', e)),
          );
      },
      Number(c.env.HANGUP_GRACE_MS) || HANGUP_GRACE,
    );
  };
  // `wrangler dev` does not pass a client's hang-up on to the Worker, so the end-to-end test
  // stands in for one with a header. Only with the development master key and ALLOW_DEV_OPS.
  const simulated = Number(c.req.header('x-temir-test-hangup-ms'));
  if (
    simulated > 0 &&
    c.env.ALLOW_DEV_OPS === 'true' &&
    usingDevMasterKey(c.env.TEMIR_MASTER_KEY)
  ) {
    setTimeout(arm, simulated);
    return;
  }
  if (!signal) return;
  if (signal.aborted) arm();
  else signal.addEventListener('abort', arm, { once: true });
}

/** The receipt outcome of a call whose client left before the upstream answered. */
function leftOutcome(startedAt: number): SettleInput['outcome'] {
  const ms = Date.now() - startedAt;
  return {
    status: 499,
    ok: false,
    latency_ms: ms,
    attempts: [{ route: 'temir', status: 0, ms, error: 'client_disconnected' }],
    failover: false,
  };
}

async function gateResponse(c: C, model: string): Promise<Response | null> {
  const halt = stopped(await managedGate(c.env), model);
  return halt ? errorJson(503, halt.type, halt.message) : null;
}

// ───────────────────────────── text ────────────────────────────────

async function chatCompletions(c: C) {
  const key = agentKey(c);
  if (!key) return unauthorized();
  const issuer = issuerOf(c);
  let buffer: ArrayBuffer | null;
  try {
    buffer = await readBody(c);
  } catch (error) {
    return errorJson(413, 'temir_request_too_large', (error as Error).message);
  }
  const json = parseJson(buffer, c.req.header('content-type') ?? 'application/json');
  if (!json) return errorJson(400, 'temir_invalid_request', 'Send a JSON chat completion request.');
  const model = findModel(json.model);
  if (!model || model.kind !== 'text') return unknownModel(json.model, 'text');
  if (!c.env.OPENROUTER_API_KEY) return unavailable('text');
  const halted = await gateResponse(c, model.id);
  if (halted) return halted;

  const maxOut = [json.max_tokens, json.max_completion_tokens].find((v) => v !== undefined);
  if (maxOut !== undefined && !(Number.isInteger(maxOut) && (maxOut as number) >= 1))
    return errorJson(400, 'temir_invalid_request', '"max_tokens" must be a whole number above 0.');
  const choices = json.n ?? 1;
  if (!(Number.isInteger(choices) && (choices as number) >= 1 && (choices as number) <= 8))
    return errorJson(400, 'temir_invalid_request', '"n" must be a whole number from 1 to 8.');
  // A reasoning budget comes out of the output limit, so the limit Temir sets leaves room for it.
  const reasoning = (json.reasoning ?? {}) as Record<string, unknown>;
  const budget = Number.isInteger(reasoning.max_tokens) ? (reasoning.max_tokens as number) : 0;
  const text = model as TextModel;
  const stub = workspace(c.env, key.workspace);
  const auth = await stub.authorizeManaged({
    secret: key.secret,
    model: model.id,
    method: 'POST',
    target: '/v1/chat/completions',
    requestBytes: buffer?.byteLength ?? 0,
    inputTokens: inputTokenBound(json, text.context),
    choices: choices as number,
    defaultOutputTokens: DEFAULT_MAX_OUTPUT + budget,
    maxOutputTokens: maxOut as number | undefined,
    requestDigest: buffer?.byteLength ? await sha256(new Uint8Array(buffer)) : undefined,
    issuer,
  });
  if (!auth.ok) return errorJson(auth.status, auth.type ?? 'temir_unauthorized', auth.error);
  if (!auth.allow) return denied(issuer, key.workspace, auth);
  const grant: Grant = auth.grant;
  const startedAt = Date.now();
  const claim = once();
  onHangUp(c, () =>
    claim()
      ? stub.settle({ grant, outcome: leftOutcome(startedAt), chargeHold: true, issuer })
      : null,
  );
  // The work runs to its end even if the client leaves, so the upstream's charge is billed.
  const work = completeChat(c, { key, issuer, model: text, json, grant, stub, claim });
  c.executionCtx.waitUntil(
    work.then(
      () => undefined,
      () => undefined,
    ),
  );
  return work;
}

async function completeChat(
  c: C,
  {
    key,
    issuer,
    model,
    json,
    grant,
    stub,
    claim,
  }: {
    key: { workspace: string };
    issuer: string;
    model: TextModel;
    json: Record<string, unknown>;
    grant: Grant;
    stub: ReturnType<typeof workspace>;
    claim: () => boolean;
  },
): Promise<Response> {
  const outbound = JSON.stringify(openRouterBody(model, json, grant.managed?.max_output_tokens));
  const result = await forward([openRouterRoute(c.env)], {
    method: 'POST',
    path: '/chat/completions',
    headers: new Headers({
      'content-type': 'application/json',
      accept: c.req.header('accept') ?? 'application/json',
      'http-referer': issuer,
      'x-title': 'Temir',
    }),
    body: new TextEncoder().encode(outbound).buffer as ArrayBuffer,
    json: null,
  });

  if (!result.response) {
    if (!claim())
      return errorJson(502, 'temir_upstream_unreachable', 'The model provider did not answer.');
    const settled = await stub.settle({ grant, outcome: outcomeOf(result, false), issuer });
    return errorJson(
      502,
      'temir_upstream_unreachable',
      `Temir could not reach the model provider (${result.attempts.map((a) => a.error).join(', ')}). You were not charged.`,
      { receipt_id: grant.id },
      temirHeaders(issuer, key.workspace, grant.id, settled),
    );
  }

  const upstream = result.response;
  const headers = downstreamHeaders(upstream.headers);
  if (isStream(upstream) && upstream.body) {
    for (const [k, v] of Object.entries(temirHeaders(issuer, key.workspace, grant.id)))
      headers.set(k, v);
    const stream = meterStream(
      upstream,
      async (digest, parser) => {
        if (!claim()) return;
        let usage = parser.usage;
        let costMicros = parser.costMicros;
        // The stream ended before its usage did (the client hung up): ask OpenRouter what it
        // billed. Without an answer the call is charged its hold.
        if (!usage && upstream.ok && parser.id) {
          const billed = await openRouterGeneration(c.env, parser.id);
          if (billed) ({ usage, costMicros } = billed);
        }
        return stub.settle({
          grant,
          outcome: outcomeOf(result, upstream.ok, true),
          usage,
          upstreamCostMicros: costMicros,
          model: parser.model,
          responseDigest: digest,
          issuer,
        });
      },
      false,
      (promise) => c.executionCtx.waitUntil(promise),
    );
    return new Response(stream, { status: upstream.status, headers });
  }

  const answer = renameModel(await upstream.text(), model.upstream_model, model.id);
  const bytes = new TextEncoder().encode(answer);
  // The hang-up timer already charged this call its hold: the client is gone, nothing to add.
  if (!claim()) return new Response(bytes, { status: upstream.status, headers });
  let parsed: ReturnType<typeof usageFromJson> = {};
  try {
    parsed = usageFromJson(JSON.parse(answer));
  } catch {
    // not JSON
  }
  const settled = await stub.settle({
    grant,
    outcome: outcomeOf(result, upstream.ok),
    usage: parsed.usage,
    upstreamCostMicros: parsed.costMicros,
    model: parsed.model,
    responseDigest: await sha256(bytes),
    issuer,
  });
  for (const [k, v] of Object.entries({
    ...temirHeaders(issuer, key.workspace, grant.id, settled),
    ...balanceHeader(settled),
  }))
    headers.set(k, v);
  return new Response(bytes, { status: upstream.status, headers });
}

// ─────────────────────────── generations ───────────────────────────

async function createGeneration(c: C) {
  const key = agentKey(c);
  if (!key) return unauthorized();
  const issuer = issuerOf(c);
  let buffer: ArrayBuffer | null;
  try {
    buffer = await readBody(c);
  } catch (error) {
    return errorJson(413, 'temir_request_too_large', (error as Error).message);
  }
  const json = parseJson(buffer, c.req.header('content-type') ?? 'application/json');
  if (!json)
    return errorJson(400, 'temir_invalid_request', 'Send JSON: {"model": "…", "input": {…}}.');
  const model = findModel(json.model);
  if (!model || model.kind === 'text') return unknownModel(json.model, 'media');
  const media = model as MediaModel;
  const input = json.input;
  if (!input || typeof input !== 'object' || Array.isArray(input))
    return errorJson(
      400,
      'temir_invalid_input',
      '"input" must be an object with at least a prompt.',
    );
  const quote = media.quote(input as Record<string, unknown>);
  if ('error' in quote) return errorJson(400, 'temir_invalid_input', quote.error);

  let webhook: string | undefined;
  if (json.webhook_url !== undefined && json.webhook_url !== null) {
    const raw = String(json.webhook_url);
    if (!/^https:\/\/[^\s]{3,2000}$/.test(raw))
      return errorJson(400, 'temir_invalid_request', 'webhook_url must be an https URL.');
    if (media.mode !== 'queue')
      return errorJson(
        400,
        'temir_invalid_request',
        `${media.id} answers in the same request; webhook_url is for video models.`,
      );
    webhook = raw;
  }
  if (!c.env.FAL_KEY) return unavailable(media.kind);
  const halted = await gateResponse(c, media.id);
  if (halted) return halted;

  const stub = workspace(c.env, key.workspace);
  const auth = await stub.authorizeManaged({
    secret: key.secret,
    model: media.id,
    method: 'POST',
    target: '/v1/generations',
    requestBytes: buffer?.byteLength ?? 0,
    requestDigest: buffer?.byteLength ? await sha256(new Uint8Array(buffer)) : undefined,
    issuer,
    quote: { units: quote.units, unit_cost: quote.unit_cost, variant: quote.variant },
  });
  if (!auth.ok) return errorJson(auth.status, auth.type ?? 'temir_unauthorized', auth.error);
  if (!auth.allow) return denied(issuer, key.workspace, auth);
  const grant: Grant = auth.grant;
  const startedAt = Date.now();
  const keepGoing = (work: Promise<Response>) => {
    // Keep going if the client hangs up, so the upstream charge always gets its receipt.
    c.executionCtx.waitUntil(
      work.then(
        () => undefined,
        () => undefined,
      ),
    );
    return work;
  };

  const finish = async (result: FalOutcome, units: number) => {
    const done = await stub.finishGeneration({
      grant,
      issuer,
      result,
      units,
      outcome: {
        status: result.ok ? 200 : result.status || 502,
        ok: result.ok,
        latency_ms: Date.now() - startedAt,
        attempts: [
          {
            route: 'temir',
            status: result.status,
            ms: result.ms,
            ...(result.ok ? {} : { error: (result.error ?? '').slice(0, 120) }),
          },
        ],
        failover: false,
      },
      responseDigest: result.output ? await sha256(canonicalize(result.output)) : undefined,
    });
    const status = result.ok ? 200 : result.status >= 400 && result.status < 500 ? 422 : 502;
    return reply(done.generation, status, {
      ...temirHeaders(issuer, key.workspace, grant.id, done.settled),
      ...balanceHeader(done.settled),
    });
  };

  if (media.mode === 'sync') {
    const claim = once();
    // fal finishes an image whether or not the client waits. If it has not answered well after
    // the client left, the image is charged its quote before the Worker is stopped.
    onHangUp(c, () =>
      claim()
        ? stub.finishGeneration({
            grant,
            issuer,
            result: {
              ok: false,
              status: 0,
              error:
                'The client left before the result; charged its quote, as the upstream bills it.',
              ms: Date.now() - startedAt,
            },
            units: 0,
            outcome: leftOutcome(startedAt),
            chargeHold: true,
          })
        : null,
    );
    return keepGoing(
      (async () => {
        const result = await falRun(c.env, media.upstream_model, quote.input);
        const units = result.ok && result.output ? media.produced(result.output, quote) : 0;
        if (!claim())
          return errorJson(499, 'temir_client_left', 'The client left before the result.');
        return finish(result, units);
      })(),
    );
  }

  // Queue the job and record it even if the client hangs up meanwhile: once fal has it, it runs.
  return keepGoing(
    (async () => {
      const hook = `${issuer}/api/hooks/fal/${key.workspace}/${grant.id}?t=${await hookToken(c.env.TEMIR_MASTER_KEY, key.workspace, grant.id)}`;
      const submitted = await falSubmit(c.env, media.upstream_model, quote.input, hook);
      if (!submitted.ok)
        return finish(
          {
            ok: false,
            status: submitted.status,
            error: submitted.error,
            ms: Date.now() - startedAt,
          },
          0,
        );
      const generation = await stub.startGeneration({
        grant,
        issuer,
        job: submitted.job,
        webhook,
      });
      return reply(generation, 202, {
        location: `${issuer}/v1/generations/${grant.id}`,
        'temir-receipt-id': grant.id,
        'temir-cost-usd': (generation.usd || 0).toFixed(6),
      });
    })(),
  );
}

async function getGeneration(c: C) {
  const parsed = parseKey(keyFromHeaders(c.req.raw.headers));
  if (!parsed) return unauthorized();
  const result = await workspace(c.env, parsed.workspace).generation(
    parsed.secret,
    parsed.kind,
    c.req.param('id')!,
  );
  if (!result.ok)
    return errorJson(
      result.status,
      result.status === 404 ? 'temir_not_found' : 'temir_unauthorized',
      result.error,
    );
  return reply(result.generation, 200, { 'cache-control': 'no-store' });
}
