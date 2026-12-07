import { describe, expect, it } from 'vitest';

import {
  canonicalize,
  createSigner,
  generateSigningJwk,
  parseReceipts,
  receiptHash,
  signCheckpoint,
  signReceipt,
  verifyChain,
  verifyCheckpoint,
  verifyReceipt,
  type ReceiptPayload,
  type SignedReceipt,
} from '../src/index.js';

function payload(
  seq: number,
  prev: string | null,
  overrides: Partial<ReceiptPayload> = {},
): ReceiptPayload {
  return {
    v: 'temir.receipt/2',
    id: `rcpt_${seq}`,
    iss: 'https://temir.test',
    ws: 'w_test',
    seq,
    prev,
    issued_at: new Date(Date.UTC(2026, 11, 6, 12, 0, seq)).toISOString(),
    agent: { id: 'agt_1', name: 'support-bot' },
    action: {
      kind: 'llm',
      route: 'openai',
      method: 'POST',
      target: '/v1/chat/completions',
      model: 'gpt-5-mini',
    },
    decision: 'allow',
    outcome: {
      status: 200,
      ok: true,
      latency_ms: 420,
      attempts: [{ route: 'openai', status: 200, ms: 420 }],
      failover: false,
    },
    usage: { input_tokens: 1200, output_tokens: 300 },
    cost: { usd_micros: 900, basis: 'tokens' },
    budget: [{ scope: 'day', limit_usd_micros: 5_000_000, spent_before: 0, spent_after: 900 }],
    digests: { policy: 'sha256:' + '0'.repeat(64) },
    ...overrides,
  };
}

async function chainOf(n: number) {
  const jwk = await generateSigningJwk();
  const signer = await createSigner(jwk);
  const receipts: SignedReceipt[] = [];
  let prev: string | null = null;
  for (let seq = 1; seq <= n; seq++) {
    const receipt = await signReceipt(payload(seq, prev), signer);
    receipts.push(receipt);
    prev = await receiptHash(receipt);
  }
  return { signer, keys: { keys: [signer.publicJwk] }, receipts };
}

describe('canonicalize (RFC 8785)', () => {
  it('sorts keys, drops whitespace and undefined members', () => {
    expect(canonicalize({ b: 1, a: [true, null, 'x'], c: undefined, d: { z: 1, y: 2 } })).toBe(
      '{"a":[true,null,"x"],"b":1,"d":{"y":2,"z":1}}',
    );
  });

  it('serializes numbers the ECMAScript way', () => {
    expect(canonicalize([1e21, 0.000001, -0, 10.5])).toBe('[1e+21,0.000001,0,10.5]');
  });

  it('rejects non-finite numbers', () => {
    expect(() => canonicalize({ x: Number.NaN })).toThrow();
  });
});

describe('receipts', () => {
  it('signs and verifies a receipt', async () => {
    const { keys, receipts } = await chainOf(1);
    const result = await verifyReceipt(receipts[0], keys);
    expect(result.problems).toEqual([]);
    expect(result.ok).toBe(true);
    expect(result.hash).toMatch(/^sha256:[0-9a-f]{64}$/);
  });

  it('detects a changed cost', async () => {
    const { keys, receipts } = await chainOf(1);
    const tampered = structuredClone(receipts[0]!);
    tampered.payload.cost.usd_micros = 1;
    const result = await verifyReceipt(tampered, keys);
    expect(result.ok).toBe(false);
    expect(result.problems).toContain('signature does not match the payload');
  });

  it('rejects receipts signed by an unknown key', async () => {
    const { receipts } = await chainOf(1);
    const other = await createSigner(await generateSigningJwk());
    const result = await verifyReceipt(receipts[0], { keys: [other.publicJwk] });
    expect(result.ok).toBe(false);
  });

  it('requires a reason on deny receipts', async () => {
    const signer = await createSigner(await generateSigningJwk());
    const receipt = await signReceipt(payload(1, null, { decision: 'deny' }), signer);
    const result = await verifyReceipt(receipt, signer.publicJwk);
    expect(result.problems).toContain('deny receipt without a reason');
  });
});

describe('chains', () => {
  it('verifies an intact chain and sums the cost', async () => {
    const { keys, receipts } = await chainOf(5);
    const chain = await verifyChain(receipts, keys, { expectedPrev: null });
    expect(chain.ok).toBe(true);
    expect(chain.count).toBe(5);
    expect(chain.last_seq).toBe(5);
    expect(chain.totals.usd_micros).toBe(4500);
  });

  it('detects a removed receipt', async () => {
    const { keys, receipts } = await chainOf(5);
    const chain = await verifyChain([receipts[0], receipts[1], receipts[3], receipts[4]], keys);
    expect(chain.ok).toBe(false);
    expect(chain.problems.join('\n')).toMatch(/missing or reordered/);
  });

  it('detects reordering', async () => {
    const { keys, receipts } = await chainOf(3);
    const chain = await verifyChain([receipts[0], receipts[2], receipts[1]], keys);
    expect(chain.ok).toBe(false);
  });

  it('detects a truncated end with a checkpoint', async () => {
    const { signer, keys, receipts } = await chainOf(4);
    const full = await verifyChain(receipts, keys);
    const checkpoint = await signCheckpoint(
      {
        v: 'temir.checkpoint/1',
        iss: 'https://temir.test',
        ws: 'w_test',
        seq: 4,
        head: full.head,
        issued_at: new Date().toISOString(),
        totals: { calls: 4, denied: 0, usd_micros: 3600 },
      },
      signer,
    );
    expect((await verifyCheckpoint(checkpoint, keys, full)).ok).toBe(true);

    const truncated = await verifyChain(receipts.slice(0, 3), keys);
    expect(truncated.ok).toBe(true);
    const result = await verifyCheckpoint(checkpoint, keys, truncated);
    expect(result.ok).toBe(false);
    expect(result.problems.join(' ')).toMatch(/cut off/);
  });
});

describe('parseReceipts', () => {
  it('reads JSON, arrays, wrapped exports and JSON Lines', async () => {
    const { receipts } = await chainOf(2);
    expect(parseReceipts(JSON.stringify(receipts[0]))).toHaveLength(1);
    expect(parseReceipts(JSON.stringify(receipts))).toHaveLength(2);
    expect(parseReceipts(JSON.stringify({ receipts }))).toHaveLength(2);
    expect(parseReceipts(receipts.map((r) => JSON.stringify(r)).join('\n'))).toHaveLength(2);
  });
});
