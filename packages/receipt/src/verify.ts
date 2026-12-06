import { receiptHash, verifySignature } from './crypto.js';
import {
  CHECKPOINT_VERSION,
  RECEIPT_VERSION,
  type Ed25519PublicJwk,
  type Jwks,
  type SignedCheckpoint,
  type SignedReceipt,
} from './types.js';

export type KeySource = Jwks | Ed25519PublicJwk[] | Ed25519PublicJwk;

export interface CheckResult {
  ok: boolean;
  /** Human-readable problems. Empty when ok. */
  problems: string[];
}

export interface ReceiptCheck extends CheckResult {
  id?: string;
  kid?: string;
  hash?: string;
}

function keyList(keys: KeySource): Ed25519PublicJwk[] {
  if (Array.isArray(keys)) return keys;
  if ('keys' in keys) return keys.keys;
  return [keys];
}

function findKey(keys: KeySource, kid: string): Ed25519PublicJwk | undefined {
  const list = keyList(keys);
  return (
    list.find((key) => key.kid === kid) ??
    (list.length === 1 && !list[0]?.kid ? list[0] : undefined)
  );
}

export function isSignedReceipt(value: unknown): value is SignedReceipt {
  if (!value || typeof value !== 'object') return false;
  const v = value as Partial<SignedReceipt>;
  return (
    !!v.payload &&
    typeof v.payload === 'object' &&
    (v.payload as { v?: unknown }).v === RECEIPT_VERSION &&
    !!v.signature &&
    typeof v.signature.sig === 'string'
  );
}

function structuralProblems(receipt: SignedReceipt): string[] {
  const p = receipt.payload;
  const problems: string[] = [];
  if (p.v !== RECEIPT_VERSION) problems.push(`unsupported receipt version ${String(p.v)}`);
  if (typeof p.id !== 'string' || !p.id) problems.push('missing id');
  if (typeof p.ws !== 'string' || !p.ws) problems.push('missing workspace');
  if (!Number.isInteger(p.seq) || p.seq < 1) problems.push('seq must be a positive integer');
  if (p.prev !== null && !/^sha256:[0-9a-f]{64}$/.test(String(p.prev)))
    problems.push('malformed prev hash');
  if (Number.isNaN(Date.parse(p.issued_at))) problems.push('issued_at is not a timestamp');
  if (!Number.isInteger(p.cost?.usd_micros) || p.cost.usd_micros < 0)
    problems.push('cost must be non-negative micro-dollars');
  if (p.decision !== 'allow' && p.decision !== 'deny')
    problems.push('decision must be allow or deny');
  if (p.decision === 'deny' && !p.reason) problems.push('deny receipt without a reason');
  return problems;
}

/** Check one receipt's structure and signature against the issuer's public keys. */
export async function verifyReceipt(receipt: unknown, keys: KeySource): Promise<ReceiptCheck> {
  if (!isSignedReceipt(receipt)) {
    return {
      ok: false,
      problems: ['not a Temir receipt (expected {payload, signature} with v = temir.receipt/2)'],
    };
  }
  const problems = structuralProblems(receipt);
  const key = findKey(keys, receipt.signature.kid);
  if (!key) {
    problems.push(`no public key with kid ${receipt.signature.kid}`);
  } else if (!(await verifySignature(receipt.payload, receipt.signature, key))) {
    problems.push('signature does not match the payload');
  }
  return {
    ok: problems.length === 0,
    problems,
    id: receipt.payload.id,
    kid: receipt.signature.kid,
    hash: await receiptHash(receipt),
  };
}

export interface ChainCheck extends CheckResult {
  count: number;
  first_seq: number | null;
  last_seq: number | null;
  head: string | null;
  totals: { usd_micros: number; denied: number };
  receipts: ReceiptCheck[];
}

/**
 * Verify an ordered run of receipts from one workspace chain. The first receipt's `prev`
 * is trusted as given unless `expectedPrev` is passed; every later link must match.
 */
export async function verifyChain(
  receipts: unknown[],
  keys: KeySource,
  options: { expectedPrev?: string | null } = {},
): Promise<ChainCheck> {
  const problems: string[] = [];
  const checks: ReceiptCheck[] = [];
  let previousHash: string | null | undefined = options.expectedPrev;
  let previousSeq: number | null = null;
  let workspace: string | null = null;
  let usd = 0;
  let denied = 0;

  for (const [index, receipt] of receipts.entries()) {
    const check = await verifyReceipt(receipt, keys);
    checks.push(check);
    if (!check.ok) {
      problems.push(`#${index + 1} ${check.id ?? ''}: ${check.problems.join('; ')}`.trim());
    }
    if (!isSignedReceipt(receipt)) continue;
    const p = receipt.payload;

    if (workspace === null) workspace = p.ws;
    else if (p.ws !== workspace)
      problems.push(`#${index + 1} ${p.id}: belongs to another workspace (${p.ws})`);

    if (previousSeq !== null && p.seq !== previousSeq + 1) {
      problems.push(
        `#${index + 1} ${p.id}: seq ${p.seq} follows ${previousSeq}; receipts are missing or reordered`,
      );
    }
    if (previousHash !== undefined && p.prev !== previousHash) {
      problems.push(`#${index + 1} ${p.id}: prev does not match the hash of the receipt before it`);
    }
    previousHash = check.hash ?? null;
    previousSeq = p.seq;
    usd += p.cost.usd_micros;
    if (p.decision === 'deny') denied += 1;
  }

  const first = receipts.find(isSignedReceipt);
  return {
    ok: problems.length === 0,
    problems,
    count: receipts.length,
    first_seq: first ? first.payload.seq : null,
    last_seq: previousSeq,
    head: previousHash ?? null,
    totals: { usd_micros: usd, denied },
    receipts: checks,
  };
}

/** Check a signed checkpoint and, optionally, that a verified chain ends exactly at it. */
export async function verifyCheckpoint(
  checkpoint: unknown,
  keys: KeySource,
  chain?: ChainCheck,
): Promise<CheckResult> {
  const problems: string[] = [];
  const cp = checkpoint as Partial<SignedCheckpoint> | null;
  if (!cp?.payload || cp.payload.v !== CHECKPOINT_VERSION || !cp.signature) {
    return { ok: false, problems: ['not a Temir checkpoint'] };
  }
  const key = findKey(keys, cp.signature.kid);
  if (!key) problems.push(`no public key with kid ${cp.signature.kid}`);
  else if (!(await verifySignature(cp.payload, cp.signature, key)))
    problems.push('checkpoint signature does not match');

  if (chain) {
    if (chain.last_seq !== cp.payload.seq) {
      problems.push(
        `chain ends at seq ${chain.last_seq ?? 'none'} but the checkpoint says ${cp.payload.seq}; receipts were cut off`,
      );
    }
    if (chain.head !== cp.payload.head)
      problems.push('chain head does not match the checkpoint head');
  }
  return { ok: problems.length === 0, problems };
}

export function keysUrl(issuer: string): string {
  return `${issuer.replace(/\/+$/, '')}/.well-known/temir-keys.json`;
}

/** Fetch the issuer's published keys. Decide yourself whether you trust that issuer. */
export async function fetchKeys(issuer: string, fetcher: typeof fetch = fetch): Promise<Jwks> {
  const response = await fetcher(keysUrl(issuer));
  if (!response.ok)
    throw new Error(`could not fetch keys from ${keysUrl(issuer)} (${response.status})`);
  const body = (await response.json()) as Jwks;
  if (!Array.isArray(body?.keys)) throw new Error('issuer returned a malformed key set');
  return body;
}

/** Parse a receipt export: a JSON receipt, a JSON array, or JSON Lines. */
export function parseReceipts(text: string): unknown[] {
  const trimmed = text.trim();
  if (!trimmed) return [];
  if (trimmed.startsWith('[')) return JSON.parse(trimmed) as unknown[];
  try {
    const single = JSON.parse(trimmed) as unknown;
    if (single && typeof single === 'object' && 'receipts' in single) {
      return (single as { receipts: unknown[] }).receipts;
    }
    return [single];
  } catch {
    return trimmed
      .split('\n')
      .map((line) => line.trim())
      .filter(Boolean)
      .map((line) => JSON.parse(line) as unknown);
  }
}
