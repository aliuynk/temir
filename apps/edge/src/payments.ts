import { fromBase64Url } from 'temir-receipt';

import type { Env } from './env';

/**
 * Credit top-ups through Dodo Payments, the merchant of record: Dodo sells the credit to the
 * customer, handles sales tax and chargebacks, and pays Temir out. Temir keeps the balance
 * itself, so no call waits on the payment provider.
 *
 * Webhooks follow the Standard Webhooks spec (also used by Polar), so moving to another
 * provider means a new checkout call and the same verifier.
 */
export const MIN_TOPUP_USD = 10;
/** Most one top-up can be; the 30-day limits per workspace are in guard.ts. */
export { MAX_TOPUP_USD } from './guard';
export const PRODUCT_NAME = 'Temir credit';

/**
 * Card top-ups need only the API key: Temir registers its own webhook endpoint at Dodo and reads
 * the signing secret through the API (see provisionWebhook). DODO_WEBHOOK_SECRET is still read
 * when set, for an endpoint created by hand.
 */
export const paymentsReady = (env: Env) => !!dodoKey(env);

/**
 * Whether Temir credit can be bought. Credit pays for Temir models and nothing else, so with a
 * live key it is on sale only while an upstream sells them: an instance that does not sell
 * models (temir.ai until the upstreams' written resale permission exists) never takes money for
 * credit nobody can spend. Test mode stays open, because test credit moves no money.
 */
export const creditOnSale = (env: Env) =>
  paymentsReady(env) && (dodoMode(env) === 'test' || !!env.OPENROUTER_API_KEY || !!env.FAL_KEY);

/** The API key as pasted, without the spaces or quotes a copy can bring along. */
export const dodoKey = (env: Env) => (env.DODO_API_KEY ?? '').trim().replace(/^["']|["']$/g, '');

/** Dodo keys say which mode they belong to; keys from before the prefixes count as live. */
export function dodoMode(env: Env): 'test' | 'live' | null {
  const key = dodoKey(env);
  if (!key) return null;
  return key.startsWith('dodo_test_') ? 'test' : 'live';
}

/** What went wrong at Dodo, in one line: its status and its own message. */
export class DodoError extends Error {
  constructor(
    readonly status: number,
    readonly detail: string,
    where: string,
  ) {
    super(`Dodo ${where} answered ${status}: ${detail}`);
  }
}

export function dodoBase(env: Env): string {
  if (env.DODO_BASE_URL) return env.DODO_BASE_URL.replace(/\/+$/, '');
  return dodoMode(env) === 'test'
    ? 'https://test.dodopayments.com'
    : 'https://live.dodopayments.com';
}

async function dodo<T>(
  env: Env,
  method: string,
  path: string,
  body?: unknown,
  fetcher: typeof fetch = fetch,
): Promise<T> {
  const response = await fetcher(`${dodoBase(env)}${path}`, {
    method,
    headers: {
      authorization: `Bearer ${dodoKey(env)}`,
      'content-type': 'application/json',
    },
    body: body === undefined ? undefined : JSON.stringify(body),
    signal: AbortSignal.timeout(20_000),
  });
  const text = await response.text();
  if (!response.ok) {
    let detail = text;
    try {
      const parsed = JSON.parse(text) as { message?: unknown; code?: unknown };
      if (typeof parsed.message === 'string')
        detail =
          typeof parsed.code === 'string' ? `${parsed.code}: ${parsed.message}` : parsed.message;
    } catch {
      // not JSON: keep the text
    }
    throw new DodoError(
      response.status,
      detail.replace(/\s+/g, ' ').trim().slice(0, 300) || '(no message)',
      `${method} ${path.split('?')[0]}`,
    );
  }
  return (text ? JSON.parse(text) : {}) as T;
}

/** Create the pay-what-you-want product credit is sold as. Done once per instance. */
export async function createCreditProduct(env: Env, fetcher?: typeof fetch): Promise<string> {
  const product = await dodo<{ product_id: string }>(
    env,
    'POST',
    '/products',
    {
      name: PRODUCT_NAME,
      description:
        'Prepaid credit for AI models sold through Temir (temir.ai). Every call is metered and comes with a signed receipt.',
      tax_category: 'saas',
      price: {
        type: 'one_time_price',
        currency: 'USD',
        price: MIN_TOPUP_USD * 100,
        discount: 0,
        purchasing_power_parity: false,
        pay_what_you_want: true,
        suggested_price: 2_500,
        tax_inclusive: false,
      },
    },
    fetcher,
  );
  if (!product.product_id) throw new Error('Dodo created no product id');
  return product.product_id;
}

export async function createCheckout(
  env: Env,
  input: {
    productId: string;
    workspace: string;
    usd: number;
    returnUrl: string;
    email?: string;
    /** The room held under the workspace's top-up limit, released once this is paid. */
    checkout?: string;
  },
  fetcher?: typeof fetch,
): Promise<{ checkout_url: string; session_id: string }> {
  const cents = Math.round(input.usd * 100);
  const session = await dodo<{ checkout_url?: string | null; session_id: string }>(
    env,
    'POST',
    '/checkouts',
    {
      product_cart: [{ product_id: input.productId, quantity: 1, amount: cents }],
      ...(input.email ? { customer: { email: input.email } } : {}),
      return_url: input.returnUrl,
      metadata: {
        temir_workspace: input.workspace,
        temir_credit_cents: String(cents),
        temir_mode: dodoMode(env) ?? 'test',
        ...(input.checkout ? { temir_checkout: input.checkout } : {}),
      },
    },
    fetcher,
  );
  if (!session.checkout_url) throw new Error('Dodo returned no checkout URL');
  return { checkout_url: session.checkout_url, session_id: session.session_id };
}

interface DodoWebhookDetails {
  id: string;
  url: string;
  disabled?: boolean | null;
}

/**
 * Find this instance's webhook endpoint at Dodo, or create it, and read its signing secret.
 * Webhook endpoints belong to one mode, so a test key and a live key each get their own.
 */
export async function provisionWebhook(
  env: Env,
  url: string,
  fetcher?: typeof fetch,
): Promise<{ id: string; secret: string; created: boolean }> {
  let found: DodoWebhookDetails | undefined;
  let iterator: string | null | undefined;
  for (let page = 0; page < 20 && !found; page++) {
    const query = new URLSearchParams({ limit: '100' });
    if (iterator) query.set('iterator', iterator);
    const list = await dodo<{
      data?: DodoWebhookDetails[];
      done?: boolean;
      iterator?: string | null;
    }>(env, 'GET', `/webhooks?${query}`, undefined, fetcher);
    found = list.data?.find((w) => w.url === url && !w.disabled);
    if (list.done !== false || !list.iterator) break;
    iterator = list.iterator;
  }
  const webhook =
    found ??
    (await dodo<DodoWebhookDetails>(
      env,
      'POST',
      '/webhooks',
      { url, description: 'Temir credit top-ups, refunds and disputes (created by Temir)' },
      fetcher,
    ));
  if (!webhook.id) throw new Error('Dodo created no webhook id');
  const { secret } = await dodo<{ secret?: string }>(
    env,
    'GET',
    `/webhooks/${encodeURIComponent(webhook.id)}/secret`,
    undefined,
    fetcher,
  );
  if (!secret) throw new Error('Dodo returned no webhook secret');
  return { id: webhook.id, secret, created: !found };
}

export interface DodoPayment {
  payment_id: string;
  /** What the customer was charged, tax included, in the smallest unit of `currency`. */
  total_amount: number;
  tax?: number | null;
  currency: string;
  /** What reached the Dodo balance, in `settlement_currency`; differs when the customer paid in another currency. */
  settlement_amount?: number | null;
  settlement_tax?: number | null;
  settlement_currency?: string | null;
  status?: string | null;
  metadata?: Record<string, unknown>;
  customer?: { email?: string };
}

/** Kinds of ledger row a payment makes. Test payments move no money, so they never buy calls. */
export type PaymentKind = 'topup' | 'test_topup';

/**
 * How much credit a payment buys, decided from the payment as Dodo's own API reports it, never
 * from the webhook body. Credit is the smaller of what Temir asked for at checkout and what was
 * actually paid, tax excluded, in US dollars. Anything else is refused and logged for a person.
 */
export function paymentCredit(
  payment: DodoPayment,
  expected: { workspace: string; cents: number; mode: 'test' | 'live' },
): { ok: true; cents: number; kind: PaymentKind; short: boolean } | { ok: false; problem: string } {
  if (payment.status !== 'succeeded')
    return { ok: false, problem: `payment status is ${payment.status ?? 'unknown'}` };
  const metadata = payment.metadata ?? {};
  if (metadata.temir_workspace !== expected.workspace)
    return { ok: false, problem: 'payment belongs to another workspace' };
  if (String(metadata.temir_credit_cents ?? '') !== String(expected.cents))
    return { ok: false, problem: 'payment metadata does not match the event' };
  // Checkouts made before the mode was written down were all test payments on temir.ai.
  const mode = metadata.temir_mode ?? 'test';
  if (mode !== expected.mode)
    return { ok: false, problem: `a ${String(mode)} payment reached a ${expected.mode} instance` };
  const whole = (n: unknown) => (typeof n === 'number' && Number.isFinite(n) ? Math.round(n) : 0);
  let paid: number;
  if (payment.currency === 'USD') paid = whole(payment.total_amount) - whole(payment.tax);
  else if (payment.settlement_currency === 'USD')
    paid = whole(payment.settlement_amount) - whole(payment.settlement_tax);
  else
    return {
      ok: false,
      problem: `paid in ${payment.currency}, settled in ${payment.settlement_currency ?? 'unknown'}`,
    };
  if (paid <= 0) return { ok: false, problem: 'nothing was paid' };
  const cents = Math.min(expected.cents, paid);
  return {
    ok: true,
    cents,
    kind: expected.mode === 'test' ? 'test_topup' : 'topup',
    short: cents < expected.cents,
  };
}

export function getPayment(env: Env, id: string, fetcher?: typeof fetch): Promise<DodoPayment> {
  return dodo<DodoPayment>(env, 'GET', `/payments/${encodeURIComponent(id)}`, undefined, fetcher);
}

// ──────────────────────── Standard Webhooks ────────────────────────

const TOLERANCE_S = 5 * 60;

function base64(bytes: Uint8Array): string {
  let binary = '';
  for (const b of bytes) binary += String.fromCharCode(b);
  return btoa(binary);
}

function secretBytes(secret: string): Uint8Array {
  const raw = secret.startsWith('whsec_') ? secret.slice(6) : secret;
  // Standard base64; fromBase64Url also reads it once + and / are mapped.
  return fromBase64Url(raw.replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''));
}

function timingSafeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

/** Sign a payload the way a Standard Webhooks sender does. Used by tests and the e2e mock. */
export async function signWebhook(
  secret: string,
  id: string,
  timestamp: number,
  body: string,
): Promise<string> {
  const key = await crypto.subtle.importKey(
    'raw',
    secretBytes(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign'],
  );
  const mac = await crypto.subtle.sign(
    'HMAC',
    key,
    new TextEncoder().encode(`${id}.${timestamp}.${body}`),
  );
  return `v1,${base64(new Uint8Array(mac))}`;
}

/** Check a Standard Webhooks signature. Returns the reason when it does not hold. */
export async function verifyWebhook(
  secret: string,
  headers: Headers,
  body: string,
  now = Date.now(),
): Promise<string | null> {
  const id = headers.get('webhook-id');
  const timestamp = Number(headers.get('webhook-timestamp'));
  const signatures = headers.get('webhook-signature');
  if (!id || !timestamp || !signatures) return 'missing webhook headers';
  if (Math.abs(now / 1000 - timestamp) > TOLERANCE_S)
    return 'webhook timestamp too old or in the future';
  const expected = (await signWebhook(secret, id, timestamp, body)).slice(3);
  const ok = signatures
    .split(' ')
    .map((s) => s.split(','))
    .some(([version, sig]) => version === 'v1' && !!sig && timingSafeEqual(sig, expected));
  return ok ? null : 'signature does not match';
}
