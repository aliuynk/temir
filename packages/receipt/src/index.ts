import { ReceiptJsonV1, ReceiptSchema } from '@ac/schemas';
import { importJWK, SignJWT } from 'jose';

export interface ReceiptSignatureOptions {
  kid: string;
  jwk: { kty: string; crv?: string; x?: string; d?: string };
}

export function validateReceipt(payload: unknown): ReceiptJsonV1 {
  return ReceiptSchema.parse(payload);
}

export async function signReceipt(
  receipt: ReceiptJsonV1,
  options: ReceiptSignatureOptions,
): Promise<string> {
  const key = await importJWK(options.jwk, 'EdDSA');
  const payload = validateReceipt(receipt);
  return await new SignJWT(payload)
    .setProtectedHeader({ alg: 'EdDSA', kid: options.kid })
    .sign(key);
}
