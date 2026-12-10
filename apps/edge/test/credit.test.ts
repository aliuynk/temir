import { describe, expect, it } from 'vitest';

import {
  affordableOutput,
  findModel,
  IMAGE_TOKENS,
  inputTokenBound,
  PROMPT_OVERHEAD_TOKENS,
  textMaximum,
  type TextModel,
} from '../src/catalog';
import { creditOnSale, paymentCredit, type DodoPayment } from '../src/payments';
import type { Env } from '../src/env';

const haiku = findModel('anthropic/claude-haiku-5.5') as TextModel;
const WS = 'wAbcdefghijk';

const paid = (over: Partial<DodoPayment> = {}): DodoPayment => ({
  payment_id: 'pay_1',
  status: 'succeeded',
  total_amount: 1200,
  tax: 200,
  currency: 'USD',
  metadata: { temir_workspace: WS, temir_credit_cents: '1000', temir_mode: 'live' },
  ...over,
});
const expected = { workspace: WS, cents: 1000, mode: 'live' as const };

describe('credit from a payment', () => {
  it('credits a succeeded live payment, tax excluded', () => {
    expect(paymentCredit(paid(), expected)).toEqual({
      ok: true,
      cents: 1000,
      kind: 'topup',
      short: false,
    });
  });

  it('never credits more than was paid', () => {
    expect(paymentCredit(paid({ total_amount: 700, tax: 0 }), expected)).toMatchObject({
      ok: true,
      cents: 700,
      short: true,
    });
  });

  it('refuses a payment that did not succeed', () => {
    for (const status of ['failed', 'processing', 'requires_customer_action', null])
      expect(paymentCredit(paid({ status }), expected).ok).toBe(false);
  });

  it('refuses a payment for another workspace or another amount', () => {
    expect(paymentCredit(paid(), { ...expected, workspace: 'wZZZZZZZZZZZ' }).ok).toBe(false);
    expect(paymentCredit(paid(), { ...expected, cents: 5000 }).ok).toBe(false);
  });

  it('makes test credit from a test payment, and refuses a test payment on a live instance', () => {
    const test = paid({
      metadata: { temir_workspace: WS, temir_credit_cents: '1000', temir_mode: 'test' },
    });
    expect(paymentCredit(test, { ...expected, mode: 'test' })).toMatchObject({
      ok: true,
      kind: 'test_topup',
    });
    expect(paymentCredit(test, expected).ok).toBe(false);
    // Checkouts from before the mode was recorded were test payments.
    const old = paid({ metadata: { temir_workspace: WS, temir_credit_cents: '1000' } });
    expect(paymentCredit(old, expected).ok).toBe(false);
  });

  it('reads a payment made in another currency from what settled in dollars', () => {
    const eur = paid({
      currency: 'EUR',
      total_amount: 1100,
      tax: 180,
      settlement_currency: 'USD',
      settlement_amount: 1150,
      settlement_tax: 190,
    });
    expect(paymentCredit(eur, expected)).toMatchObject({ ok: true, cents: 960, short: true });
    expect(paymentCredit({ ...eur, settlement_currency: 'EUR' }, expected).ok).toBe(false);
  });
});

describe('when credit is on sale', () => {
  const env = (vars: Partial<Record<'DODO_API_KEY' | 'OPENROUTER_API_KEY' | 'FAL_KEY', string>>) =>
    vars as unknown as Env;

  it('never takes live money for credit when no upstream sells models', () => {
    expect(creditOnSale(env({ DODO_API_KEY: 'dodo_live_key' }))).toBe(false);
    expect(creditOnSale(env({ DODO_API_KEY: 'legacy-live-key' }))).toBe(false);
  });

  it('sells credit with a live key once an upstream is switched on', () => {
    expect(creditOnSale(env({ DODO_API_KEY: 'dodo_live_key', OPENROUTER_API_KEY: 'sk-or' }))).toBe(
      true,
    );
    expect(creditOnSale(env({ DODO_API_KEY: 'dodo_live_key', FAL_KEY: 'fal' }))).toBe(true);
  });

  it('keeps test mode open, because test credit moves no money', () => {
    expect(creditOnSale(env({ DODO_API_KEY: 'dodo_test_key' }))).toBe(true);
  });

  it('is off without a payment key', () => {
    expect(creditOnSale(env({ OPENROUTER_API_KEY: 'sk-or', FAL_KEY: 'fal' }))).toBe(false);
  });
});

describe('the most a text call can cost', () => {
  it('bounds input by text bytes, a fixed count per image, and the context for files', () => {
    const textOnly = { messages: [{ role: 'user', content: 'hello' }] };
    const bytes = 'messages'.length + 'role'.length + 'user'.length + 'content'.length + 5;
    expect(inputTokenBound(textOnly)).toBe(PROMPT_OVERHEAD_TOKENS + bytes);

    const image = {
      messages: [
        {
          role: 'user',
          content: [
            { type: 'text', text: 'what is this' },
            {
              type: 'image_url',
              image_url: { url: `data:image/png;base64,${'A'.repeat(50_000)}` },
            },
          ],
        },
      ],
    };
    // The picture counts IMAGE_TOKENS, not its 50 KB of base64.
    expect(inputTokenBound(image)).toBeLessThan(PROMPT_OVERHEAD_TOKENS + IMAGE_TOKENS + 200);
    expect(inputTokenBound(image)).toBeGreaterThan(IMAGE_TOKENS);

    const pdf = {
      messages: [{ role: 'user', content: [{ type: 'file', file: { file_data: 'x' } }] }],
    };
    expect(inputTokenBound(pdf, 200_000)).toBe(200_000);
    // Multi-byte text counts every byte.
    expect(inputTokenBound({ m: '日本語' })).toBe(PROMPT_OVERHEAD_TOKENS + 1 + 9);
  });

  it('caps output at what the credit can pay for', () => {
    const credit = textMaximum(haiku, 2000, 1000);
    expect(affordableOutput(haiku, 2000, credit)).toBe(1000);
    expect(affordableOutput(haiku, 2000, credit, 2)).toBe(500);
    expect(affordableOutput(haiku, 2000, 0)).toBe(0);
  });
});
