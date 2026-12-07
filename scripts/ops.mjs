#!/usr/bin/env node
// Operator commands for a Temir instance: what is switched on, manual credit, price drift.
//
//   pnpm ops status                       upstream keys, payments, ledger totals
//   pnpm ops credit <workspace> <usd> [note]   add (or with a negative amount, take back) credit
//   pnpm ops check                        compare catalogue prices with the upstream's list
//   pnpm ops audit <workspace>            the balance a workspace serves against its ledger
//
// The operator token is derived from TEMIR_MASTER_KEY, so the key never leaves this machine.
// It is read from the TEMIR_MASTER_KEY environment variable, or from the JSON file that
// `pnpm keys --json` wrote (--keys <file>, default ~/Desktop/Temir/temir-production-keys.json).
// Pass --url to talk to another instance (default https://temir.ai).
import { createHmac } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';

const args = process.argv.slice(2);
const flag = (name, fallback) => {
  const i = args.indexOf(`--${name}`);
  if (i === -1) return fallback;
  const value = args[i + 1];
  args.splice(i, 2);
  return value;
};
const base = flag('url', 'https://temir.ai').replace(/\/$/, '');
const keysFile = flag('keys', join(homedir(), 'Desktop/Temir/temir-production-keys.json'));
const [command, ...rest] = args;

function masterKey() {
  if (process.env.TEMIR_MASTER_KEY) return process.env.TEMIR_MASTER_KEY;
  if (existsSync(keysFile)) {
    const parsed = JSON.parse(readFileSync(keysFile, 'utf8'));
    if (parsed.TEMIR_MASTER_KEY) return parsed.TEMIR_MASTER_KEY;
  }
  console.error(
    `No master key. Set TEMIR_MASTER_KEY or pass --keys <file> (looked in ${keysFile}).`,
  );
  process.exit(1);
}

const token = `tmo_${createHmac('sha256', masterKey()).update('temir-operator-v1').digest('hex')}`;

async function call(method, path, body) {
  const res = await fetch(`${base}${path}`, {
    method,
    headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await res.text();
  if (!res.ok) {
    console.error(`${method} ${path} → ${res.status} ${text}`);
    process.exit(1);
  }
  return JSON.parse(text);
}

switch (command) {
  case 'status': {
    console.log(JSON.stringify(await call('GET', '/api/ops/status'), null, 2));
    break;
  }
  case 'credit': {
    const [workspace, usd, ...note] = rest;
    if (!workspace || !usd) {
      console.error('usage: pnpm ops credit <workspace id> <usd> [note]');
      process.exit(1);
    }
    const result = await call('POST', '/api/ops/credits', {
      workspace,
      usd: Number(usd),
      note: note.join(' ') || undefined,
    });
    console.log(
      `${result.applied === false ? 'already applied' : 'applied'} · balance now $${(result.balance_usd_micros / 1e6).toFixed(2)}`,
    );
    break;
  }
  case 'audit': {
    const [workspace] = rest;
    if (!workspace) {
      console.error('usage: pnpm ops audit <workspace id>');
      process.exit(1);
    }
    const result = await call(
      'GET',
      `/api/ops/credit-audit?workspace=${encodeURIComponent(workspace)}`,
    );
    console.log(JSON.stringify(result, null, 2));
    if (!result.ok) process.exit(2);
    break;
  }
  case 'check': {
    const result = await call('GET', '/api/ops/catalog-check');
    console.log(JSON.stringify(result, null, 2));
    if (result.drift?.length) {
      console.error(`\nPrices moved upstream for: ${result.drift.join(', ')}`);
      process.exit(2);
    }
    break;
  }
  default:
    console.error(
      'usage: pnpm ops <status | credit <workspace> <usd> [note] | audit <workspace> | check> [--url …]',
    );
    process.exit(1);
}
