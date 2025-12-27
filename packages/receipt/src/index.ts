import {
  ReceiptJsonV1,
  ReceiptSchema,
  ReceiptUnsignedJsonV1,
  ReceiptUnsignedSchema,
} from '@temir/schemas';
import { CompactSign, importJWK } from 'jose';

export interface ReceiptSignatureOptions {
  kid: string;
  jwk: { kty: string; crv?: string; x?: string; d?: string };
}

export function validateReceipt(payload: unknown): ReceiptJsonV1 {
  return ReceiptSchema.parse(payload);
}

export function validateReceiptPayload(payload: unknown): ReceiptUnsignedJsonV1 {
  return ReceiptUnsignedSchema.parse(payload);
}

export async function signReceiptPayload(
  receiptPayload: ReceiptUnsignedJsonV1,
  options: ReceiptSignatureOptions,
): Promise<{ alg: 'EdDSA'; kid: string; jws: string }> {
  const key = await importJWK(options.jwk, 'EdDSA');
  const payload = validateReceiptPayload(receiptPayload);
  const encoded = Buffer.from(JSON.stringify(payload));
  const jws = await new CompactSign(encoded)
    .setProtectedHeader({ alg: 'EdDSA', kid: options.kid })
    .sign(key);
  return { alg: 'EdDSA', kid: options.kid, jws };
}

export function attachReceiptSignature(
  receiptPayload: ReceiptUnsignedJsonV1,
  signature: { alg: 'EdDSA' | 'ES256'; kid: string; jws: string },
): ReceiptJsonV1 {
  return ReceiptSchema.parse({
    ...receiptPayload,
    signature,
  });
}
