import { createSigner, type Ed25519PrivateJwk, type Signer } from '@temir/receipt';

/**
 * Development signing key. Receipts signed with it verify, but anyone can forge them,
 * so the verifier and the dashboard flag its key id. Set TEMIR_SIGNING_KEY in production.
 */
export const DEV_SIGNING_KEY: Ed25519PrivateJwk = {
  kty: 'OKP',
  crv: 'Ed25519',
  x: '2Vjz0UMZrLrtOITMQVw0N687onuWClD5UFHFR7zwqRA',
  d: 'pSxCqDHW_RQPDF1aK5336ybqe6rwq-fCZKMebxna0fg',
  kid: 'dev-FP-eh2DgX-Mr-fPwKAh0tjpOQgn1yX1lOq91emUGGjg',
  alg: 'EdDSA',
  use: 'sig',
};

let cached: { raw: string | undefined; signer: Promise<Signer> } | undefined;

export function getSigner(raw: string | undefined): Promise<Signer> {
  if (cached && cached.raw === raw) return cached.signer;
  const jwk = raw ? (JSON.parse(raw) as Ed25519PrivateJwk) : DEV_SIGNING_KEY;
  const signer = createSigner(jwk);
  cached = { raw, signer };
  return signer;
}

export function usingDevSigningKey(raw: string | undefined): boolean {
  return !raw;
}
