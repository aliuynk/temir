#!/usr/bin/env node
// Generates the two production secrets and prints the wrangler commands that store them.
//   TEMIR_SIGNING_KEY  Ed25519 private JWK that signs receipts (its public half is published).
//   TEMIR_MASTER_KEY   32 random bytes that encrypt provider API keys at rest (AES-GCM).
// Nothing is written to disk. Store both in a password manager: losing the signing key means
// new receipts get a new kid; losing the master key means re-entering every provider key.
import { webcrypto as crypto } from 'node:crypto';

const b64url = (bytes) => Buffer.from(bytes).toString('base64url');

const pair = await crypto.subtle.generateKey({ name: 'Ed25519' }, true, ['sign', 'verify']);
const jwk = await crypto.subtle.exportKey('jwk', pair.privateKey);
// RFC 7638 thumbprint of the public key, used as the key id on every receipt.
const canonical = JSON.stringify({ crv: jwk.crv, kty: jwk.kty, x: jwk.x });
const kid = b64url(
  new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(canonical))),
);
const signing = JSON.stringify({ kty: jwk.kty, crv: jwk.crv, x: jwk.x, d: jwk.d, kid });
const master = b64url(crypto.getRandomValues(new Uint8Array(32)));

if (process.argv.includes('--json')) {
  console.log(JSON.stringify({ TEMIR_SIGNING_KEY: signing, TEMIR_MASTER_KEY: master }, null, 2));
} else {
  console.log(`Signing key id: ${kid}\n`);
  console.log('Store them as Worker secrets (run from apps/edge):\n');
  console.log(`  echo '${signing}' | npx wrangler secret put TEMIR_SIGNING_KEY`);
  console.log(`  echo '${master}' | npx wrangler secret put TEMIR_MASTER_KEY\n`);
  console.log(
    'For local development, put the same two lines in apps/edge/.dev.vars as NAME=value.',
  );
}
