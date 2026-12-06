import { fromBase64Url, toBase64Url } from '@temir/receipt';

/**
 * Provider credentials are encrypted with AES-GCM before they are written to storage.
 * TEMIR_MASTER_KEY is 32 random bytes, base64url. Without it a fixed development key is
 * used and the instance says so at /api/health.
 */
const DEV_MASTER_KEY = 'dGVtaXItZGV2ZWxvcG1lbnQta2V5LWRvLW5vdC11c2U';

let cached: { raw: string; key: Promise<CryptoKey> } | undefined;

function masterKey(raw: string | undefined): Promise<CryptoKey> {
  const value = raw || DEV_MASTER_KEY;
  if (cached?.raw === value) return cached.key;
  const bytes = fromBase64Url(value);
  const material = new Uint8Array(32);
  material.set(bytes.slice(0, 32));
  const key = crypto.subtle.importKey('raw', material, 'AES-GCM', false, ['encrypt', 'decrypt']);
  cached = { raw: value, key };
  return key;
}

export async function encryptSecret(plain: string, raw: string | undefined): Promise<string> {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const data = await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv },
    await masterKey(raw),
    new TextEncoder().encode(plain),
  );
  return `v1.${toBase64Url(iv)}.${toBase64Url(data)}`;
}

export async function decryptSecret(sealed: string, raw: string | undefined): Promise<string> {
  const [version, iv, data] = sealed.split('.');
  if (version !== 'v1' || !iv || !data) throw new Error('unreadable secret');
  const plain = await crypto.subtle.decrypt(
    { name: 'AES-GCM', iv: fromBase64Url(iv) },
    await masterKey(raw),
    fromBase64Url(data),
  );
  return new TextDecoder().decode(plain);
}

export function usingDevMasterKey(raw: string | undefined): boolean {
  return !raw;
}
