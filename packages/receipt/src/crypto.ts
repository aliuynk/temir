import { canonicalize } from './jcs.js';
import { fromBase64Url, toArrayBuffer, toBase64Url, toHex, utf8 } from './encoding.js';
import type {
  CheckpointPayload,
  Ed25519PrivateJwk,
  Ed25519PublicJwk,
  ReceiptPayload,
  ReceiptSignature,
  SignedCheckpoint,
  SignedReceipt,
} from './types.js';

const ED25519 = { name: 'Ed25519' } as const;

function subtle(): SubtleCrypto {
  const c = globalThis.crypto;
  if (!c?.subtle) throw new Error('WebCrypto is not available in this runtime');
  return c.subtle;
}

export async function sha256(data: Uint8Array | string): Promise<string> {
  const bytes = typeof data === 'string' ? utf8(data) : data;
  const digest = await subtle().digest('SHA-256', toArrayBuffer(bytes));
  return `sha256:${toHex(digest)}`;
}

/** RFC 7638 thumbprint of an Ed25519 key, base64url. Used as the key id. */
export async function jwkThumbprint(
  jwk: Pick<Ed25519PublicJwk, 'crv' | 'kty' | 'x'>,
): Promise<string> {
  const members = `{"crv":"${jwk.crv}","kty":"${jwk.kty}","x":"${jwk.x}"}`;
  const digest = await subtle().digest('SHA-256', toArrayBuffer(utf8(members)));
  return toBase64Url(digest);
}

export interface Signer {
  kid: string;
  publicJwk: Ed25519PublicJwk;
  sign(bytes: Uint8Array): Promise<string>;
}

export async function generateSigningJwk(): Promise<Ed25519PrivateJwk> {
  const pair = (await subtle().generateKey(ED25519, true, ['sign', 'verify'])) as CryptoKeyPair;
  const jwk = (await subtle().exportKey('jwk', pair.privateKey)) as JsonWebKey;
  const base = { kty: 'OKP', crv: 'Ed25519', x: jwk.x as string } as const;
  return { ...base, d: jwk.d as string, kid: await jwkThumbprint(base), alg: 'EdDSA', use: 'sig' };
}

export async function createSigner(privateJwk: Ed25519PrivateJwk): Promise<Signer> {
  const key = await subtle().importKey(
    'jwk',
    { kty: 'OKP', crv: 'Ed25519', x: privateJwk.x, d: privateJwk.d },
    ED25519,
    false,
    ['sign'],
  );
  const kid = privateJwk.kid ?? (await jwkThumbprint(privateJwk));
  const publicJwk: Ed25519PublicJwk = {
    kty: 'OKP',
    crv: 'Ed25519',
    x: privateJwk.x,
    kid,
    alg: 'EdDSA',
    use: 'sig',
  };
  return {
    kid,
    publicJwk,
    async sign(bytes) {
      const signature = await subtle().sign(ED25519, key, toArrayBuffer(bytes));
      return toBase64Url(signature);
    },
  };
}

async function signPayload<T>(payload: T, signer: Signer): Promise<ReceiptSignature> {
  const sig = await signer.sign(utf8(canonicalize(payload)));
  return { alg: 'Ed25519', kid: signer.kid, sig };
}

export async function signReceipt(payload: ReceiptPayload, signer: Signer): Promise<SignedReceipt> {
  return { payload, signature: await signPayload(payload, signer) };
}

export async function signCheckpoint(
  payload: CheckpointPayload,
  signer: Signer,
): Promise<SignedCheckpoint> {
  return { payload, signature: await signPayload(payload, signer) };
}

/** Hash that the next receipt on the chain stores in `prev`: sha256 of JCS(whole signed receipt). */
export async function receiptHash(receipt: SignedReceipt): Promise<string> {
  return sha256(canonicalize(receipt));
}

export async function verifySignature(
  payload: unknown,
  signature: ReceiptSignature,
  jwk: Ed25519PublicJwk,
): Promise<boolean> {
  if (signature.alg !== 'Ed25519') return false;
  try {
    const key = await subtle().importKey(
      'jwk',
      { kty: 'OKP', crv: 'Ed25519', x: jwk.x },
      ED25519,
      false,
      ['verify'],
    );
    return await subtle().verify(
      ED25519,
      key,
      toArrayBuffer(fromBase64Url(signature.sig)),
      toArrayBuffer(utf8(canonicalize(payload))),
    );
  } catch {
    return false;
  }
}
