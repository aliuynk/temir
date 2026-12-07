import type { Hono } from 'hono';

import { CATALOG, CATALOG_CHECKED_AT, type CatalogModel } from './catalog';
import type { Env } from './env';
import { adminKey, body, errorJson, issuerOf, workspace, type C } from './http';
import {
  createCheckout,
  createCreditProduct,
  dodoBase,
  DodoError,
  dodoMode,
  getPayment,
  MAX_TOPUP_USD,
  MIN_TOPUP_USD,
  paymentCredit,
  paymentsReady,
  verifyWebhook,
} from './payments';
import { usingDevMasterKey } from './secrets';
import type { CreditKind } from './types';
import { upstreamReady } from './upstream';

const platform = (env: Env) => env.PLATFORM.get(env.PLATFORM.idFromName('platform'));

/** Credit top-ups, the payment provider's webhook, and the operator API. */
export function billingRoutes(app: Hono<{ Bindings: Env }>) {
  app.get('/api/v1/billing', async (c) => {
    const key = adminKey(c);
    if (!key) return c.json({ error: 'missing or malformed admin key (tma_…)' }, 401);
    const result = await workspace(c.env, key.workspace).admin(key.secret, 'billing.get');
    // Register the payment webhook ahead of the first checkout, so paying never waits on it.
    if (result.status === 200 && paymentsReady(c.env))
      c.executionCtx.waitUntil(
        ensureWebhook(c.env, issuerOf(c)).then(
          () => undefined,
          (error: unknown) =>
            console.error(`Dodo webhook setup failed: ${(error as Error).message}`),
        ),
      );
    if (result.status !== 200)
      return new Response(result.json, {
        status: result.status,
        headers: { 'content-type': 'application/json' },
      });
    return c.json({
      ...(JSON.parse(result.json) as Record<string, unknown>),
      payments: {
        enabled: paymentsReady(c.env),
        mode: dodoMode(c.env),
        min_usd: MIN_TOPUP_USD,
        max_usd: MAX_TOPUP_USD,
      },
      upstreams: upstreamReady(c.env),
    });
  });

  app.get('/api/v1/generations', async (c) => {
    const key = adminKey(c);
    if (!key) return c.json({ error: 'missing or malformed admin key (tma_…)' }, 401);
    const result = await workspace(c.env, key.workspace).admin(key.secret, 'generations.list', {
      limit: c.req.query('limit'),
    });
    const json = result.status === 200 ? `{"object":"list","data":${result.json}}` : result.json;
    return new Response(json, {
      status: result.status,
      headers: { 'content-type': 'application/json' },
    });
  });

  app.post('/api/v1/billing/checkout', async (c) => {
    const key = adminKey(c);
    if (!key) return c.json({ error: 'missing or malformed admin key (tma_…)' }, 401);
    // Check the key before talking to the payment provider.
    const check = await workspace(c.env, key.workspace).admin(key.secret, 'workspace.get');
    if (check.status !== 200)
      return new Response(check.json, {
        status: check.status,
        headers: { 'content-type': 'application/json' },
      });
    if (!paymentsReady(c.env))
      return c.json({ error: 'Card payments are not switched on for this instance yet.' }, 503);
    const input = await body(c);
    const usd = Number(input.amount_usd);
    if (!Number.isInteger(usd) || usd < MIN_TOPUP_USD || usd > MAX_TOPUP_USD)
      return c.json(
        {
          error: `amount_usd must be a whole number of dollars from ${MIN_TOPUP_USD} to ${MAX_TOPUP_USD}`,
        },
        400,
      );
    const email =
      typeof input.email === 'string' && /^[^\s@]+@[^\s@]+$/.test(input.email)
        ? input.email
        : undefined;
    try {
      // The endpoint that credits the payment must exist before anyone pays.
      await ensureWebhook(c.env, issuerOf(c));
      const productId = await creditProduct(c.env);
      const session = await createCheckout(c.env, {
        productId,
        workspace: key.workspace,
        usd,
        email,
        returnUrl: `${issuerOf(c)}/app/billing?topup=done`,
      });
      return c.json(session);
    } catch (error) {
      // One line, so the log keeps Dodo's own words.
      console.error(`Checkout failed (${dodoMode(c.env)} mode): ${(error as Error).message}`);
      if (error instanceof DodoError && error.status >= 400 && error.status < 500)
        return c.json({ error: `The payment provider refused the checkout: ${error.detail}` }, 502);
      return c.json({ error: 'The payment provider did not answer. Try again in a minute.' }, 502);
    }
  });

  app.post('/api/billing/dodo', async (c) => {
    const secrets = await webhookSecrets(c.env);
    if (!secrets.length) return c.json({ error: 'payments not configured' }, 503);
    const raw = await c.req.text();
    let problem: string | null = 'no webhook secret';
    for (const secret of secrets) {
      problem = await verifyWebhook(secret, c.req.raw.headers, raw);
      if (!problem) break;
    }
    if (problem) return c.json({ error: problem }, 401);
    let event: { type?: string; data?: Record<string, unknown> };
    try {
      event = JSON.parse(raw) as typeof event;
    } catch {
      return c.json({ error: 'body is not JSON' }, 400);
    }
    try {
      const outcome = await handlePaymentEvent(c.env, event.type ?? '', event.data ?? {});
      return c.json({ ok: true, ...outcome });
    } catch (error) {
      if (!(error instanceof RetryLater)) throw error;
      console.error(`Payment webhook deferred: ${error.message}`);
      return c.json({ error: 'try again later' }, 503);
    }
  });

  // ── operator API: the instance owner, authenticated with a token derived from the master key ──

  app.get('/api/ops/status', async (c) => {
    const denied = await operatorDenied(c);
    if (denied) return denied;
    return c.json({
      upstreams: upstreamReady(c.env),
      payments: {
        configured: paymentsReady(c.env),
        mode: dodoMode(c.env),
        webhook: paymentsReady(c.env)
          ? await ensureWebhook(c.env, issuerOf(c)).catch((error: Error) => ({
              error: error.message,
            }))
          : null,
      },
      ledger: await platform(c.env).summary(),
    });
  });

  app.post('/api/ops/credits', async (c) => {
    const denied = await operatorDenied(c);
    if (denied) return denied;
    const input = await body(c);
    const ws = String(input.workspace ?? '');
    const usd = Number(input.usd);
    if (
      !/^w[0-9A-Za-z]{11}$/.test(ws) ||
      !Number.isFinite(usd) ||
      usd === 0 ||
      Math.abs(usd) > 10_000
    )
      return c.json({ error: 'send {workspace, usd, note}; usd non-zero, at most 10,000' }, 400);
    const id = String(input.id ?? `ops_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`);
    const result = await workspace(c.env, ws).applyCredit({
      id,
      kind: usd > 0 ? 'grant' : 'adjust',
      usd_micros: Math.round(usd * 1e6),
      note: String(input.note ?? (usd > 0 ? 'Credit from Temir' : 'Adjustment')),
    });
    if (!result.ok) return c.json({ error: 'no such workspace' }, 404);
    return c.json({ id, ...result });
  });

  // The balance a workspace serves from memory against the one its ledger adds up to.
  app.get('/api/ops/credit-audit', async (c) => {
    const denied = await operatorDenied(c);
    if (denied) return denied;
    const ws = c.req.query('workspace') ?? '';
    if (!/^w[0-9A-Za-z]{11}$/.test(ws)) return c.json({ error: 'send ?workspace=w…' }, 400);
    return c.json(await workspace(c.env, ws).creditAudit());
  });

  app.get('/api/ops/catalog-check', async (c) => {
    const denied = await operatorDenied(c);
    if (denied) return denied;
    return c.json(await catalogCheck(c.env));
  });
}

// ───────────────────────────── payments ────────────────────────────

/** The pay-what-you-want product credit is sold as, made once per payment account. */
/** Make sure Dodo posts payment events to this instance; see Platform.dodoWebhook. */
export function ensureWebhook(env: Env, issuer: string) {
  return platform(env).dodoWebhook(`${issuer}/api/billing/dodo`);
}

/** Secrets a payment webhook may be signed with: the one set by hand, and the registered one. */
async function webhookSecrets(env: Env): Promise<string[]> {
  const secrets: string[] = [];
  if (env.DODO_WEBHOOK_SECRET) secrets.push(env.DODO_WEBHOOK_SECRET);
  if (paymentsReady(env)) {
    const registered = await platform(env).dodoWebhookSecret();
    if (registered) secrets.push(registered);
  }
  return secrets;
}

async function creditProduct(env: Env): Promise<string> {
  const store = platform(env);
  const name = `dodo_product:${dodoBase(env)}`;
  const known = await store.setting(name);
  if (known) return known;
  const id = await createCreditProduct(env);
  await store.setSetting(name, id);
  return id;
}

const cents = (value: unknown) => {
  const n = typeof value === 'string' ? Number(value) : value;
  return typeof n === 'number' && Number.isFinite(n) && n > 0 ? Math.round(n) : 0;
};

async function workspaceOfPayment(env: Env, paymentId: string) {
  const known = await platform(env).payment(paymentId);
  if (known) return known;
  // A payment made before the index existed: ask the provider.
  const payment = await getPayment(env, paymentId).catch(() => null);
  const ws = payment?.metadata?.temir_workspace;
  const credited = cents(payment?.metadata?.temir_credit_cents);
  if (typeof ws !== 'string' || !credited) return null;
  return {
    workspace: ws,
    usd_micros: credited * 10_000,
    refunded_micros: 0,
    test: (payment?.metadata?.temir_mode ?? 'test') !== 'live',
  };
}

/** The provider could not be asked right now; the webhook answers 503 so Dodo sends it again. */
export class RetryLater extends Error {}

/**
 * Apply one verified payment event. Credit comes only from a payment Dodo's own API reports
 * as succeeded, for no more than was paid; test payments add test credit, which buys nothing.
 * Every step is idempotent, so a webhook sent twice changes nothing the second time.
 */
export async function handlePaymentEvent(
  env: Env,
  type: string,
  data: Record<string, unknown>,
): Promise<{ handled: boolean; detail?: string }> {
  const paymentId = typeof data.payment_id === 'string' ? data.payment_id : '';

  if (type === 'payment.succeeded') {
    const metadata = (data.metadata ?? {}) as Record<string, unknown>;
    const ws = metadata.temir_workspace;
    const asked = cents(metadata.temir_credit_cents);
    if (typeof ws !== 'string' || !/^w[0-9A-Za-z]{11}$/.test(ws) || !asked || !paymentId)
      return { handled: false, detail: 'not a Temir credit payment' };
    const mode = dodoMode(env);
    if (!mode) return { handled: false, detail: 'payments are off' };
    // The event is signed, but the amount is still read back from Dodo itself.
    let confirmed;
    try {
      confirmed = await getPayment(env, paymentId);
    } catch (error) {
      if (error instanceof DodoError && error.status === 404) {
        console.error(`Payment ${paymentId} not credited: Dodo (${mode}) does not know it`);
        return { handled: false, detail: 'Dodo does not know this payment' };
      }
      throw new RetryLater(`could not confirm payment ${paymentId}: ${(error as Error).message}`);
    }
    const credit = paymentCredit(confirmed, { workspace: ws, cents: asked, mode });
    if (!credit.ok) {
      console.error(`Payment ${paymentId} not credited: ${credit.problem}`);
      return { handled: false, detail: credit.problem };
    }
    if (credit.short)
      console.error(
        `Payment ${paymentId} paid less than asked: credited ${credit.cents} of ${asked} cents`,
      );
    const usd_micros = credit.cents * 10_000;
    const test = credit.kind === 'test_topup';
    await platform(env).recordPayment({ id: paymentId, workspace: ws, usd_micros, test });
    const applied = await workspace(env, ws).applyCredit({
      id: `pay_${paymentId}`,
      kind: credit.kind,
      usd_micros,
      note: test ? `Test payment ${paymentId}, no money moved` : `Card payment ${paymentId}`,
    });
    return { handled: applied.ok, detail: applied.applied ? 'credited' : 'already credited' };
  }

  if (type === 'refund.succeeded' || type === 'dispute.opened' || type === 'dispute.won') {
    if (!paymentId) return { handled: false, detail: 'no payment id' };
    const payment = await workspaceOfPayment(env, paymentId);
    if (!payment) return { handled: false, detail: 'payment not found' };
    const prefix = payment.test ? 'test_' : '';
    const amount = cents(data.amount) * 10_000;
    const isRefund = type === 'refund.succeeded';
    const ref = String((isRefund ? data.refund_id : data.dispute_id) ?? paymentId);
    const ledger = workspace(env, payment.workspace);
    if (type === 'dispute.won') {
      // Give back exactly what this dispute took, and nothing for a dispute that took nothing.
      const taken = -((await ledger.creditEntry(`dispute_${ref}`)) ?? 0);
      if (taken <= 0) return { handled: false, detail: 'the dispute took no credit' };
      const applied = await ledger.applyCredit({
        id: `dispute_${ref}_won`,
        kind: `${prefix}dispute` as CreditKind,
        usd_micros: taken,
        note: `Dispute ${ref} won, credit restored`,
      });
      if (applied.applied) await platform(env).markPayment(paymentId, 'paid', -taken);
      return { handled: true, detail: applied.applied ? 'credit restored' : 'already restored' };
    }
    // Never take back more than the payment added: a refund can include sales tax.
    const remaining = Math.max(0, payment.usd_micros - payment.refunded_micros);
    const take = Math.min(amount || remaining, remaining);
    const applied = await ledger.applyCredit({
      id: isRefund ? `refund_${ref}` : `dispute_${ref}`,
      kind: `${prefix}${isRefund ? 'refund' : 'dispute'}` as CreditKind,
      usd_micros: -take,
      note: isRefund
        ? `Refund ${ref} of payment ${paymentId}`
        : `Dispute ${ref} opened on payment ${paymentId}`,
    });
    if (applied.applied)
      await platform(env).markPayment(paymentId, isRefund ? 'refunded' : 'disputed', take);
    return { handled: true, detail: applied.applied ? 'credit removed' : 'already applied' };
  }

  return { handled: false, detail: `ignored ${type}` };
}

// ───────────────────────────── operator ────────────────────────────

/**
 * The operator token is derived from TEMIR_MASTER_KEY, so the instance owner needs no extra
 * secret: `pnpm ops` computes it from the same key. With the development key it is public,
 * so the operator API is closed unless ALLOW_DEV_OPS is set (tests only).
 */
export async function operatorToken(masterKey: string | undefined): Promise<string> {
  const key = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(masterKey ?? 'dev'),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign'],
  );
  const mac = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode('temir-operator-v1'));
  return `tmo_${[...new Uint8Array(mac)].map((b) => b.toString(16).padStart(2, '0')).join('')}`;
}

async function operatorDenied(c: C): Promise<Response | null> {
  if (usingDevMasterKey(c.env.TEMIR_MASTER_KEY) && c.env.ALLOW_DEV_OPS !== 'true')
    return c.json({ error: 'not found' }, 404);
  const sent = (c.req.header('authorization') ?? '').replace(/^bearer\s+/i, '').trim();
  const want = await operatorToken(c.env.TEMIR_MASTER_KEY);
  if (sent.length !== want.length)
    return errorJson(401, 'temir_unauthorized', 'operator token required');
  let diff = 0;
  for (let i = 0; i < want.length; i++) diff |= sent.charCodeAt(i) ^ want.charCodeAt(i);
  return diff === 0 ? null : errorJson(401, 'temir_unauthorized', 'operator token required');
}

interface PriceCheck {
  id: string;
  upstream_model: string;
  listed: unknown;
  live: unknown;
  ok: boolean | null;
  note?: string;
}

/** Compare the catalogue's upstream costs with what the upstreams charge today. */
async function catalogCheck(env: Env) {
  const rows: PriceCheck[] = [];
  const text = CATALOG.filter(
    (m): m is Extract<CatalogModel, { kind: 'text' }> => m.kind === 'text',
  );
  const media = CATALOG.filter(
    (m): m is Exclude<CatalogModel, { kind: 'text' }> => m.kind !== 'text',
  );

  if (env.OPENROUTER_API_KEY) {
    try {
      const base = (env.OPENROUTER_BASE_URL || 'https://openrouter.ai/api/v1').replace(/\/+$/, '');
      const res = await fetch(`${base}/models`, {
        headers: { authorization: `Bearer ${env.OPENROUTER_API_KEY}` },
      });
      const list =
        ((await res.json()) as { data?: { id: string; pricing?: Record<string, string> }[] })
          .data ?? [];
      const byId = new Map(list.map((m) => [m.id, m]));
      for (const m of text) {
        const live = byId.get(m.upstream_model);
        const input = Number(live?.pricing?.prompt) * 1e6;
        const output = Number(live?.pricing?.completion) * 1e6;
        rows.push({
          id: m.id,
          upstream_model: m.upstream_model,
          listed: m.cost,
          live: live ? { input: round(input), output: round(output) } : null,
          // max_price keeps the actual charge at or under the listed cost, so cheaper is fine.
          ok: live ? input <= m.cost.input + 1e-9 && output <= m.cost.output + 1e-9 : false,
          ...(live ? {} : { note: 'model not found upstream' }),
        });
      }
    } catch (error) {
      rows.push({
        id: 'openrouter',
        upstream_model: '',
        listed: null,
        live: null,
        ok: null,
        note: String(error),
      });
    }
  }

  if (env.FAL_KEY) {
    try {
      const params = media
        .map((m) => `endpoint_id=${encodeURIComponent(m.upstream_model)}`)
        .join('&');
      const res = await fetch(`https://api.fal.ai/v1/models/pricing?${params}`, {
        headers: { authorization: `Key ${env.FAL_KEY}` },
      });
      const body = (await res.json()) as {
        prices?: { endpoint_id: string; unit_price: number; unit: string; currency: string }[];
      };
      const byId = new Map((body.prices ?? []).map((p) => [p.endpoint_id, p]));
      for (const m of media) {
        const live = byId.get(m.upstream_model);
        const base = m.prices[0]!.unit_cost / 1e6;
        rows.push({
          id: m.id,
          upstream_model: m.upstream_model,
          listed: m.prices.map((p) => ({
            variant: p.variant,
            usd: p.unit_cost / 1e6,
            unit: m.unit,
          })),
          live: live ?? null,
          ok: live ? live.unit_price <= base + 1e-9 : null,
          note: live
            ? `fal bills per ${live.unit}; compare with the first listed variant`
            : 'no price returned',
        });
      }
    } catch (error) {
      rows.push({
        id: 'fal',
        upstream_model: '',
        listed: null,
        live: null,
        ok: null,
        note: String(error),
      });
    }
  }

  return {
    catalog_checked_at: CATALOG_CHECKED_AT,
    checked_at: new Date().toISOString(),
    upstreams: upstreamReady(env),
    drift: rows.filter((r) => r.ok === false).map((r) => r.id),
    rows,
  };
}

const round = (n: number) => Math.round(n * 1e6) / 1e6;
