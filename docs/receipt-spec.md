# Temir receipt format (`temir.receipt/2`)

A Temir receipt is a signed statement that one agent made, or was refused, one call. Anyone holding a receipt and the issuer's public key can check it without contacting the issuer. This document is enough to write a verifier in any language; the reference verifier is [`temir-receipt`](../packages/receipt) (MIT).

## Envelope

```json
{
  "payload": { "v": "temir.receipt/2", "...": "..." },
  "signature": { "alg": "Ed25519", "kid": "<key id>", "sig": "<base64url>" }
}
```

- `sig` is an Ed25519 signature over the UTF-8 bytes of `JCS(payload)`, where JCS is the JSON Canonicalization Scheme of [RFC 8785](https://www.rfc-editor.org/rfc/rfc8785).
- `kid` is the [RFC 7638](https://www.rfc-editor.org/rfc/rfc7638) JWK thumbprint (SHA-256, base64url) of the signing key's public JWK. Development keys use a `dev-` prefix and must not be trusted.
- Unknown fields must be ignored by verifiers but are covered by the signature.

## Payload

| Field       | Type                       | Meaning                                                                                                                                                                                         |
| ----------- | -------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `v`         | `"temir.receipt/2"`        | Format version.                                                                                                                                                                                 |
| `id`        | string                     | Receipt id, `rcpt_` + 22 characters. Also the value of the `temir-receipt-id` response header.                                                                                                  |
| `iss`       | URL                        | The Temir instance that signed it. Its public keys are at `{iss}/.well-known/temir-keys.json`.                                                                                                  |
| `ws`        | string                     | Workspace id. Every receipt of a workspace sits on one chain.                                                                                                                                   |
| `seq`       | integer ≥ 1                | Position on the workspace chain. Consecutive, no gaps.                                                                                                                                          |
| `prev`      | `"sha256:<hex>"` or `null` | Hash of the previous signed receipt (see Chain). `null` only for `seq` 1.                                                                                                                       |
| `issued_at` | RFC 3339                   | When the receipt was signed.                                                                                                                                                                    |
| `agent`     | `{id, name}`               | The agent whose key made the call.                                                                                                                                                              |
| `action`    | object                     | `kind` (`llm`, `tool`, `http`, `generation`), `route`, `method`, `target` (upstream path, or `/mcp`), optional `model`, optional `tool`. Models Temir sells use route `temir`.                  |
| `decision`  | `allow` or `deny`          | Whether Temir forwarded the call.                                                                                                                                                               |
| `reason`    | string                     | Only on `deny`: `budget_exceeded`, `call_cap_exceeded`, `route_not_allowed`, `tool_not_allowed`, `agent_paused`, `unknown_route`, `insufficient_credit`, `model_not_allowed`, `unpriced_model`. |
| `outcome`   | object                     | Only on `allow`: final `status`, `ok`, `latency_ms`, `attempts[]` (`route`, `status`, `ms`, optional `error`), `failover`, optional `streamed`.                                                 |
| `usage`     | object                     | Token counts as reported by the provider: `input_tokens`, `output_tokens`, `cached_input_tokens`, `cache_write_input_tokens`. For generations: `units` and `unit` (`image` or `second`).        |
| `cost`      | object                     | `usd_micros` (integer, 1 USD = 1,000,000) and `basis`: `tokens`, `per_call`, `units`, `none` or `unpriced`.                                                                                     |
| `budget`    | array                      | One entry per scope (`day`, `month`): `limit_usd_micros` (or `null`), `spent_before`, `spent_after`.                                                                                            |
| `digests`   | object                     | `request` and `response`: `sha256:<hex>` of the bodies. `policy`: hash of the agent's policy at decision time. Temir stores digests, never the bodies.                                          |

All money is integer micro-dollars so that sums are exact.

## Chain

Each receipt's `prev` is `"sha256:" + hex(SHA-256(UTF-8(JCS(previous_signed_receipt))))`, where the previous signed receipt is the full envelope, signature included. A verifier walking an export in `seq` order checks:

1. every signature verifies against a key from the issuer's key set;
2. `seq` increases by exactly 1;
3. each `prev` equals the hash of the receipt before it;
4. every receipt has the same `ws`.

A changed field breaks the signature. A removed or reordered receipt breaks 2 or 3. Removing receipts from the end of an export cannot be seen from the chain alone; checkpoints cover that.

## Checkpoint (`temir.checkpoint/1`)

```json
{
  "payload": {
    "v": "temir.checkpoint/1",
    "iss": "...",
    "ws": "...",
    "seq": 1284,
    "head": "sha256:...",
    "issued_at": "...",
    "totals": { "calls": 1284, "denied": 37, "usd_micros": 41270000 }
  },
  "signature": { "alg": "Ed25519", "kid": "...", "sig": "..." }
}
```

A checkpoint is signed the same way. An export verifies against it when the last receipt's `seq` equals `seq` and its hash equals `head`. Fetch one from `GET /api/v1/checkpoint` when you take an export.

## Keys

`GET {iss}/.well-known/temir-keys.json` returns a JWK Set of Ed25519 public keys (`kty: OKP`, `crv: Ed25519`, `x`, `kid`). Rotate by adding the new key and keeping the old one in the set for as long as its receipts must verify.

## Relation to other work

The format follows the same approach as the IETF drafts on signed agent receipts, for example [draft-farley-acta-signed-receipts](https://datatracker.ietf.org/doc/draft-farley-acta-signed-receipts/): JCS canonicalization, Ed25519, hash chaining. Temir does not claim conformance with any of them; the drafts are still changing.
