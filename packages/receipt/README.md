# @temir/receipt

Create and verify [Temir](https://github.com/aliuynk/temir) receipts: Ed25519-signed, RFC 8785 canonical, hash-chained records of what an AI agent did and what it cost. Zero dependencies; runs anywhere WebCrypto has Ed25519 (Node 22+, Deno, Bun, Cloudflare Workers, current browsers).

## Command line

```bash
npx @temir/receipt receipts.jsonl --checkpoint checkpoint.json
npx @temir/receipt receipt.json --issuer https://temir.example.com
npx @temir/receipt https://temir.example.com/r/wXXXXXXXXXXX/rcpt_…
cat export.jsonl | npx @temir/receipt - --keys keys.json --json
```

Input can be one receipt, a JSON array, `{"receipts": [...]}` or JSON Lines. Keys are fetched from `{iss}/.well-known/temir-keys.json` unless `--keys` names a JWKS file. Exit code `0` means everything verified, `1` means at least one problem, `2` means the input could not be read.

## Library

```ts
import {
  fetchKeys,
  parseReceipts,
  verifyChain,
  verifyCheckpoint,
  verifyReceipt,
} from '@temir/receipt';

const receipts = parseReceipts(await readFile('receipts.jsonl', 'utf8'));
const keys = await fetchKeys('https://temir.example.com');
const chain = await verifyChain(receipts, keys);
const checkpoint = await verifyCheckpoint(JSON.parse(cp), keys, chain);
console.log(chain.ok && checkpoint.ok, chain.totals);
```

| Function                                                              |                                                                      |
| --------------------------------------------------------------------- | -------------------------------------------------------------------- |
| `verifyReceipt(receipt, keys)`                                        | Structure and signature of one receipt                               |
| `verifyChain(receipts, keys)`                                         | Every receipt, plus `seq` continuity, `prev` links and one workspace |
| `verifyCheckpoint(checkpoint, keys, chain?)`                          | Checkpoint signature; with a chain, that it ends at the checkpoint   |
| `signReceipt`, `signCheckpoint`, `createSigner`, `generateSigningJwk` | Issue receipts (used by the Temir edge and the in-browser demo)      |
| `canonicalize`, `receiptHash`, `jwkThumbprint`                        | RFC 8785 JCS, chain hash, RFC 7638 key id                            |

The format is specified in [docs/receipt-spec.md](https://github.com/aliuynk/temir/blob/main/docs/receipt-spec.md).

## License

MIT
