#!/usr/bin/env node
/**
 * temir-receipt: check Temir receipts without trusting Temir.
 *
 *   temir-receipt receipts.jsonl
 *   temir-receipt receipt.json --issuer https://temir.example.com
 *   temir-receipt export.jsonl --keys keys.json --checkpoint checkpoint.json
 *   curl -s .../export | temir-receipt -
 */
import { readFile } from 'node:fs/promises';

import { formatUsd } from './money.js';
import type { Jwks, SignedReceipt } from './types.js';
import {
  fetchKeys,
  isSignedReceipt,
  keysUrl,
  parseReceipts,
  verifyChain,
  verifyCheckpoint,
} from './verify.js';

interface Args {
  input?: string;
  keys?: string;
  issuer?: string;
  checkpoint?: string;
  json: boolean;
}

function parseArgs(argv: string[]): Args {
  const args: Args = { json: false };
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === '--keys') args.keys = argv[++i];
    else if (arg === '--issuer') args.issuer = argv[++i];
    else if (arg === '--checkpoint') args.checkpoint = argv[++i];
    else if (arg === '--json') args.json = true;
    else if (arg === '-h' || arg === '--help') {
      process.stdout.write(
        'Usage: temir-receipt <file|url|-> [--issuer URL] [--keys file|url] [--checkpoint file] [--json]\n',
      );
      process.exit(0);
    } else args.input = arg;
  }
  return args;
}

async function load(source: string): Promise<string> {
  if (source === '-') {
    const chunks: Buffer[] = [];
    for await (const chunk of process.stdin) chunks.push(chunk as Buffer);
    return Buffer.concat(chunks).toString('utf8');
  }
  if (/^https?:\/\//.test(source)) {
    // A public receipt page (/r/:ws/:id) is HTML; its JSON lives at /api/r/:ws/:id.
    const url = source.replace(
      /^(https?:\/\/[^/]+)\/r\/(w[0-9A-Za-z]{11})\/([\w-]+)\/?$/,
      '$1/api/r/$2/$3',
    );
    const response = await fetch(url);
    if (!response.ok) throw new Error(`GET ${url} returned ${response.status}`);
    return response.text();
  }
  return readFile(source, 'utf8');
}

const color = process.stdout.isTTY
  ? {
      green: (s: string) => `\x1b[32m${s}\x1b[0m`,
      red: (s: string) => `\x1b[31m${s}\x1b[0m`,
      dim: (s: string) => `\x1b[2m${s}\x1b[0m`,
    }
  : { green: (s: string) => s, red: (s: string) => s, dim: (s: string) => s };

async function main(): Promise<void> {
  const args = parseArgs(process.argv.slice(2));
  if (!args.input) throw new Error('give a receipt file, URL or - for stdin (see --help)');

  const receipts = parseReceipts(await load(args.input));
  if (receipts.length === 0) throw new Error('no receipts found in input');

  const first = receipts.find(isSignedReceipt) as SignedReceipt | undefined;
  const issuer = args.issuer ?? first?.payload.iss;
  if (args.issuer && first && first.payload.iss !== args.issuer) {
    throw new Error(
      `receipts were issued by ${first.payload.iss}, not the pinned issuer ${args.issuer}`,
    );
  }

  let keys: Jwks;
  let keySource: string;
  if (args.keys) {
    keys = JSON.parse(await load(args.keys)) as Jwks;
    keySource = args.keys;
  } else if (issuer) {
    keys = await fetchKeys(issuer);
    keySource = keysUrl(issuer);
  } else {
    throw new Error('no issuer found; pass --keys');
  }

  const chain = await verifyChain(receipts, keys);
  const checkpoint = args.checkpoint
    ? await verifyCheckpoint(JSON.parse(await load(args.checkpoint)), keys, chain)
    : undefined;
  const ok = chain.ok && (checkpoint?.ok ?? true);

  if (args.json) {
    process.stdout.write(
      `${JSON.stringify({ ok, chain, checkpoint, keys: keySource }, null, 2)}\n`,
    );
  } else {
    const lines = [
      `${ok ? color.green('✓ verified') : color.red('✗ failed')}  ${chain.count} receipt${chain.count === 1 ? '' : 's'}`,
      color.dim(`  issuer      ${issuer ?? 'unknown'}`),
      color.dim(`  keys        ${keySource}`),
      color.dim(`  seq         ${chain.first_seq ?? '-'} → ${chain.last_seq ?? '-'}`),
      color.dim(`  head        ${chain.head ?? '-'}`),
      color.dim(
        `  total cost  ${formatUsd(chain.totals.usd_micros)}  (${chain.totals.denied} denied)`,
      ),
    ];
    if (checkpoint)
      lines.push(color.dim(`  checkpoint  ${checkpoint.ok ? 'matches' : 'does not match'}`));
    for (const problem of [...chain.problems, ...(checkpoint?.problems ?? [])])
      lines.push(color.red(`  - ${problem}`));
    if (!args.checkpoint && chain.count > 1) {
      lines.push(
        color.dim('  note: pass --checkpoint to also prove no receipts were cut off the end'),
      );
    }
    process.stdout.write(`${lines.join('\n')}\n`);
  }
  process.exit(ok ? 0 : 1);
}

main().catch((error: unknown) => {
  process.stderr.write(`temir-receipt: ${error instanceof Error ? error.message : String(error)}\n`);
  process.exit(2);
});
