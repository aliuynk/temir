#!/usr/bin/env node
// Operator commands for a Temir instance: what is switched on, manual credit, price drift.
//
//   pnpm ops status                       upstream keys, payments, ledger totals
//   pnpm ops credit <workspace> <usd> [note]   add (or with a negative amount, take back) credit
//   pnpm ops check                        compare catalogue prices with the upstream's list
//   pnpm ops audit <workspace>            the balance a workspace serves against its ledger
//
// Protecting the money (see docs/models.md, "Keeping the money safe"):
//   pnpm ops tick                         run the hourly check now and print its report
//   pnpm ops alerts                       alerts the monitor raised, newest first
//   pnpm ops pause [reason]               stop selling every model at once
//   pnpm ops resume                       sell again (after a pause by hand or by the monitor)
//   pnpm ops model <id> on|off [reason]   stop or restart one model
//   pnpm ops freeze <workspace> [reason]  stop one workspace spending its credit
//   pnpm ops unfreeze <workspace>         let it spend again
//   pnpm ops limit <workspace> <usd|default>   its top-up limit per 30 days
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
  case 'tick': {
    const report = await call('POST', '/api/ops/tick');
    console.log(JSON.stringify(report, null, 2));
    if (report.alerts?.some((a) => a.level === 'critical')) process.exit(2);
    break;
  }
  case 'alerts': {
    const { alerts } = await call('GET', '/api/ops/alerts');
    if (!alerts.length) console.log('No alerts.');
    for (const a of alerts)
      console.log(
        `${new Date(a.last_ts).toISOString()}  ${a.level.padEnd(8)} ${a.resolved_ts ? '(closed) ' : ''}${a.message}`,
      );
    break;
  }
  case 'pause': {
    const result = await call('POST', '/api/ops/pause', {
      reason: rest.join(' ') || 'stopped by the operator',
    });
    console.log(`Model sales paused: ${result.paused?.reason}`);
    break;
  }
  case 'resume': {
    await call('POST', '/api/ops/resume');
    console.log('Model sales resumed.');
    break;
  }
  case 'model': {
    const [model, state, ...reason] = rest;
    if (!model || !['on', 'off'].includes(state)) {
      console.error('usage: pnpm ops model <model id> on|off [reason]');
      process.exit(1);
    }
    const result = await call('POST', '/api/ops/models', {
      model,
      enabled: state === 'on',
      reason: reason.join(' ') || undefined,
    });
    console.log(
      `${model} is ${state === 'on' ? 'on sale' : 'stopped'}. Stopped now: ${Object.keys(result.disabled).join(', ') || 'none'}`,
    );
    break;
  }
  case 'freeze':
  case 'unfreeze': {
    const [workspace, ...reason] = rest;
    if (!workspace) {
      console.error(
        `usage: pnpm ops ${command} <workspace id>${command === 'freeze' ? ' [reason]' : ''}`,
      );
      process.exit(1);
    }
    const result = await call('POST', '/api/ops/workspaces', {
      workspace,
      frozen: command === 'freeze' ? reason.join(' ') || 'Put on hold by Temir.' : null,
    });
    console.log(
      result.frozen ? `${workspace} is on hold: ${result.frozen}` : `${workspace} can spend again.`,
    );
    break;
  }
  case 'limit': {
    const [workspace, usd] = rest;
    if (!workspace || !usd) {
      console.error('usage: pnpm ops limit <workspace id> <usd per 30 days | default>');
      process.exit(1);
    }
    const result = await call('POST', '/api/ops/workspaces', {
      workspace,
      limit_usd: usd === 'default' ? null : Number(usd),
    });
    const a = result.allowance;
    console.log(
      `${workspace}: $${a.window_micros / 1e6} per 30 days (${a.tier}), $${a.used_micros / 1e6} used, next top-up up to $${Math.floor(a.max_micros / 1e6)}.`,
    );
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
      'usage: pnpm ops <status | credit | audit | check | tick | alerts | pause | resume | model | freeze | unfreeze | limit> [--url …]',
    );
    process.exit(1);
}
