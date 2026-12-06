const ALPHABET = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz';

export function randomId(length: number): string {
  let out = '';
  while (out.length < length) {
    // 62 does not divide 256 evenly; skip bytes >= 248 so every character is equally likely.
    for (const byte of crypto.getRandomValues(new Uint8Array(length * 2))) {
      if (byte < 248) out += ALPHABET[byte % 62];
      if (out.length === length) break;
    }
  }
  return out;
}

export const newWorkspaceId = () => `w${randomId(11)}`;
export const newAgentId = () => `agt_${randomId(12)}`;
export const newKeyId = () => `key_${randomId(12)}`;
export const newReceiptId = () => `rcpt_${randomId(22)}`;

export type KeyKind = 'agent' | 'admin';

export interface ParsedKey {
  kind: KeyKind;
  workspace: string;
  secret: string;
}

/** Agent keys look like tmr_<workspace>_<secret>; admin keys like tma_<workspace>_<secret>. */
export function parseKey(raw: string | null | undefined): ParsedKey | null {
  if (!raw) return null;
  const match = /^(tmr|tma)_(w[0-9A-Za-z]{11})_([0-9A-Za-z]{32})$/.exec(raw.trim());
  if (!match) return null;
  return { kind: match[1] === 'tma' ? 'admin' : 'agent', workspace: match[2]!, secret: match[3]! };
}

export function makeKey(
  kind: KeyKind,
  workspace: string,
): { key: string; secret: string; hint: string } {
  const secret = randomId(32);
  const key = `${kind === 'admin' ? 'tma' : 'tmr'}_${workspace}_${secret}`;
  return { key, secret, hint: `${key.slice(0, 4)}…${secret.slice(-4)}` };
}

export async function hashSecret(secret: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(secret));
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

/** Pull a Temir key from Authorization, x-api-key (Anthropic SDKs) or x-temir-key. */
export function keyFromHeaders(headers: Headers, url?: URL): string | null {
  const auth = headers.get('authorization');
  if (auth?.toLowerCase().startsWith('bearer ')) return auth.slice(7).trim();
  return (
    headers.get('x-api-key') ?? headers.get('x-temir-key') ?? url?.searchParams.get('key') ?? null
  );
}
