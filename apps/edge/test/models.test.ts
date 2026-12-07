import { describe, expect, it } from 'vitest';

import {
  CATALOG,
  findModel,
  MARKUP_BPS,
  publicCatalog,
  textCharge,
  textMaximum,
  textPrice,
  unitPrice,
  type MediaModel,
  type TextModel,
} from '../src/catalog';
import { signWebhook, verifyWebhook } from '../src/payments';
import { decide, DEFAULT_POLICY, modelAllowed, normalizePolicy } from '../src/policy';
import { openRouterBody } from '../src/upstream';

const media = (id: string) => findModel(id) as MediaModel;
const text = (id: string) => findModel(id) as TextModel;

describe('catalogue', () => {
  it('has text, image and video models with unique ids', () => {
    const ids = CATALOG.map((m) => m.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const kind of ['text', 'image', 'video'])
      expect(CATALOG.some((m) => m.kind === kind)).toBe(true);
  });

  it('marks every price up by the same published share', () => {
    expect(MARKUP_BPS).toBe(2_000);
    const haiku = textPrice(text('anthropic/claude-haiku-5.5'));
    expect(haiku.input).toBeCloseTo(0.12);
    expect(haiku.output).toBeCloseTo(0.6);
    expect(haiku.cached_input).toBeCloseTo(0.012);
    expect(unitPrice(3_000)).toBe(3_600);
  });

  it('bills cached tokens at the input price when the upstream publishes no cache price', () => {
    const flash = textPrice(text('google/gemini-3.8-flash'));
    expect(flash.cached_input).toBeCloseTo(flash.input);
  });

  it('charges text from usage and nothing without it', () => {
    const haiku = text('anthropic/claude-haiku-5.5');
    expect(
      textCharge(haiku, { input_tokens: 6000, cached_input_tokens: 4000, output_tokens: 2000 }),
    ).toEqual({
      usd_micros: 1968,
      basis: 'tokens',
    });
    expect(textCharge(haiku, undefined)).toEqual({ usd_micros: 0, basis: 'none' });
    // Input at twice its price (a cache write is the dearest rate), every choice at full output.
    expect(textMaximum(haiku, 1000, 1000)).toBe(Math.round(1000 * 0.12 * 2 + 1000 * 0.6));
    expect(textMaximum(haiku, 1000, 1000, 3)).toBe(Math.round(1000 * 0.12 * 2 + 3000 * 0.6));
  });

  it('makes priced fields explicit and refuses inputs it cannot price', () => {
    const kling = media('kling/kling-3-pro').quote({ prompt: 'sea', duration: 7 });
    expect(kling).toMatchObject({ units: 7, unit_cost: 168_000, variant: 'with audio' });
    expect('input' in kling && kling.input).toMatchObject({ duration: '7', generate_audio: true });
    expect(media('kling/kling-3-pro').quote({ prompt: 'sea', duration: 30 })).toHaveProperty(
      'error',
    );
    expect(media('kling/kling-3-pro').quote({ duration: 5 })).toEqual({
      error: 'prompt is required',
    });

    const wan = media('alibaba/wan-3').quote({ prompt: 'x' });
    // Wan defaults to 1080p upstream; Temir asks for 720p unless told otherwise.
    expect('input' in wan && wan.input.resolution).toBe('720p');
    expect(media('alibaba/wan-3').quote({ prompt: 'x', resolution: '1080p' })).toMatchObject({
      unit_cost: 200_000,
    });

    expect(media('minimax/h3-max').quote({ prompt: 'x', resolution: '1080P' })).toHaveProperty(
      'error',
    );
    expect(
      media('google/nano-banana-2').quote({ prompt: 'x', resolution: '4K', num_images: 2 }),
    ).toMatchObject({
      units: 2,
      unit_cost: 160_000,
    });
  });

  it('never forwards fields that turn off safety checks or bill extra', () => {
    const q = media('black-forest-labs/flux-schnell').quote({
      prompt: 'x',
      enable_safety_checker: false,
      sync_mode: true,
      seed: 7,
    });
    expect('input' in q && q.input).toEqual({
      prompt: 'x',
      seed: 7,
      image_size: 'landscape_4_3',
      num_images: 1,
    });
    const seedream = media('bytedance/seedream-5-lite').quote({ prompt: 'x', max_images: 6 });
    expect('input' in seedream && seedream.input).toMatchObject({
      max_images: 1,
      sequential_image_generation: 'disabled',
    });
  });

  it('keeps image sizes within the priced size', () => {
    const flux = media('black-forest-labs/flux-2-pro');
    expect(
      flux.quote({ prompt: 'x', image_size: { width: 1024, height: 1024 } }),
    ).not.toHaveProperty('error');
    expect(flux.quote({ prompt: 'x', image_size: { width: 1440, height: 1024 } })).toHaveProperty(
      'error',
    );
    expect(flux.quote({ prompt: 'x', image_size: 'auto_4K' })).toHaveProperty('error');
  });

  it('counts images that actually came back', () => {
    const flux = media('black-forest-labs/flux-schnell');
    const quote = flux.quote({ prompt: 'x', num_images: 3 });
    if ('error' in quote) throw new Error(quote.error);
    expect(flux.produced({ images: [{}, {}] }, quote)).toBe(2);
  });

  it('publishes prices and availability', () => {
    const list = publicCatalog({ openrouter: false, fal: true });
    const haiku = list.find((m) => m.id === 'anthropic/claude-haiku-5.5')!;
    expect(haiku.available).toBe(false);
    expect(haiku.pricing).toMatchObject({
      input_per_million_usd: 0.12,
      output_per_million_usd: 0.6,
    });
    const kling = list.find((m) => m.id === 'kling/kling-3-pro')!;
    expect(kling.available).toBe(true);
    expect(kling.pricing).toMatchObject({
      unit: 'second',
      variants: [
        { variant: 'with audio', usd: 0.2016 },
        { variant: 'no audio', usd: 0.1344 },
      ],
    });
  });
});

describe('OpenRouter body', () => {
  it('caps the upstream price and strips paid extras', () => {
    const body = openRouterBody(text('anthropic/claude-sonnet-5.5'), {
      model: 'anthropic/claude-sonnet-5.5',
      messages: [],
      stream: true,
      models: ['openai/gpt-6.2-astra'],
      plugins: [{ id: 'web' }],
      provider: { order: ['x'], max_price: { prompt: 99 } },
    });
    expect(body.models).toBeUndefined();
    expect(body.plugins).toBeUndefined();
    expect(body.provider).toEqual({
      max_price: { prompt: 2, completion: 10 },
      allow_fallbacks: true,
    });
    expect(body.stream_options).toEqual({ include_usage: true });
    expect(body.usage).toEqual({ include: true });
  });
});

describe('model policy', () => {
  it('limits an agent to some models', () => {
    const policy = normalizePolicy({ models: ['anthropic/*', 'gpt-5-mini'] });
    expect(modelAllowed(policy, 'anthropic/claude-haiku-5.5')).toBe(true);
    expect(modelAllowed(policy, 'GPT-5-mini')).toBe(true);
    expect(modelAllowed(policy, 'openai/gpt-6-luna')).toBe(false);
    expect(modelAllowed({ ...DEFAULT_POLICY, models: undefined }, 'anything')).toBe(true);
    expect(
      decide({
        status: 'active',
        policy,
        route: 'temir',
        model: 'openai/gpt-6-luna',
        budget: { day_spent: 0, month_spent: 0, reserved: 0 },
        minimum: 0,
      }),
    ).toEqual({ allow: false, reason: 'model_not_allowed' });
  });
});

describe('payment webhooks', () => {
  const secret = `whsec_${btoa('a-test-secret-that-is-long-enough')}`;
  const now = Date.now();
  const ts = Math.floor(now / 1000);

  it('accepts a correctly signed Standard Webhooks payload', async () => {
    const body = '{"type":"payment.succeeded"}';
    const headers = new Headers({
      'webhook-id': 'msg_1',
      'webhook-timestamp': String(ts),
      'webhook-signature': `v1,bogus ${await signWebhook(secret, 'msg_1', ts, body)}`,
    });
    expect(await verifyWebhook(secret, headers, body, now)).toBeNull();
  });

  it('refuses a changed body, a wrong secret or an old timestamp', async () => {
    const body = '{"type":"payment.succeeded"}';
    const sig = await signWebhook(secret, 'msg_1', ts, body);
    const headers = (t = ts, s = sig) =>
      new Headers({
        'webhook-id': 'msg_1',
        'webhook-timestamp': String(t),
        'webhook-signature': s,
      });
    expect(await verifyWebhook(secret, headers(), body.replace('succeeded', 'failed'), now)).toBe(
      'signature does not match',
    );
    expect(await verifyWebhook(`whsec_${btoa('another-secret')}`, headers(), body, now)).toBe(
      'signature does not match',
    );
    expect(await verifyWebhook(secret, headers(ts - 3600), body, now)).toMatch(/timestamp/);
    expect(await verifyWebhook(secret, new Headers(), body, now)).toBe('missing webhook headers');
  });
});
