import { importJWK, JWTPayload, SignJWT } from 'jose';

export interface ReceiptSignatureOptions {
  kid: string;
  jwk: { kty: string; crv?: string; x?: string; d?: string };
}

export async function signReceipt(payload: JWTPayload, options: ReceiptSignatureOptions): Promise<string> {
  const key = await importJWK(options.jwk, 'EdDSA');
  return await new SignJWT(payload).setProtectedHeader({ alg: 'EdDSA', kid: options.kid }).sign(key);
}


