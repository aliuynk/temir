import { describe, expect, it } from 'vitest';

import {
  balanceAlerts,
  costOf,
  DAY_MS,
  ESTABLISHED_WINDOW_USD,
  gapLevel,
  MAX_OPEN_CHECKOUTS,
  MAX_TOPUP_USD,
  NEW_WINDOW_USD,
  reconcile,
  shouldSend,
  spikeAlert,
  topUpAllowance,
  type Snapshot,
} from '../src/guard';
import type { Env } from '../src/env';
import { alertSender, composeAlert, notify, webhookRequest } from '../src/notify';

const USD = 1_000_000;
const NOW = Date.parse('2026-12-08T12:00:00Z');
const fresh = { first_paid_at: null, disputes: 0, limit_micros: null, frozen: null };
const none = { micros: 0, count: 0 };

describe('top-up limits', () => {
  it('lets a new workspace add at most $200 at a time and $200 in 30 days', () => {
    const a = topUpAllowance(fresh, 0, none, NOW);
    expect(a).toMatchObject({ tier: 'new', blocked: null, window_micros: NEW_WINDOW_USD * USD });
    expect(a.max_micros).toBe(MAX_TOPUP_USD * USD);

    const after = topUpAllowance(fresh, 150 * USD, none, NOW);
    expect(after.max_micros).toBe(50 * USD);
    const full = topUpAllowance(fresh, 200 * USD, none, NOW);
    expect(full.max_micros).toBe(0);
    expect(full.blocked).toMatch(/limit of \$200/);
  });

  it('counts unpaid checkouts, so several opened at once cannot pass the limit', () => {
    const a = topUpAllowance(fresh, 0, { micros: 150 * USD, count: 1 }, NOW);
    expect(a.max_micros).toBe(50 * USD);
    const many = topUpAllowance(fresh, 0, { micros: 50 * USD, count: MAX_OPEN_CHECKOUTS }, NOW);
    expect(many.blocked).toMatch(/unpaid checkouts/);
  });

  it('raises the limit after a month of payments, never after a dispute', () => {
    const old = { ...fresh, first_paid_at: NOW - 31 * DAY_MS };
    expect(topUpAllowance(old, 0, none, NOW)).toMatchObject({
      tier: 'established',
      window_micros: ESTABLISHED_WINDOW_USD * USD,
      max_micros: MAX_TOPUP_USD * USD,
    });
    expect(topUpAllowance({ ...old, first_paid_at: NOW - 29 * DAY_MS }, 0, none, NOW).tier).toBe(
      'new',
    );
    expect(topUpAllowance({ ...old, disputes: 1 }, 0, none, NOW).tier).toBe('new');
  });

  it("follows the operator's limit, and allows nothing while credit is frozen", () => {
    const custom = topUpAllowance({ ...fresh, limit_micros: 5_000 * USD }, 0, none, NOW);
    expect(custom).toMatchObject({ tier: 'custom', max_micros: MAX_TOPUP_USD * USD });
    const zero = topUpAllowance({ ...fresh, limit_micros: 0 }, 0, none, NOW);
    expect(zero.max_micros).toBe(0);
    const frozen = topUpAllowance({ ...fresh, frozen: 'disputed' }, 0, none, NOW);
    expect(frozen).toMatchObject({ tier: 'frozen', max_micros: 0 });
    expect(frozen.blocked).toMatch(/dispute/);
  });
});

const snap = (hour: number, over: Partial<Snapshot> = {}): Snapshot => ({
  hour,
  ts: hour * 3_600_000,
  or_usage: null,
  fal_balance: null,
  billed_or: 0,
  billed_fal: 0,
  ...over,
});

describe('reconciliation', () => {
  it('finds nothing when the upstream spent what the bill less the markup says', () => {
    const rows = [
      snap(1, { or_usage: 10 * USD }),
      snap(2, { or_usage: 20 * USD, billed_or: 12 * USD }),
      snap(3, { or_usage: 30 * USD, billed_or: 12 * USD }),
    ];
    const [or] = reconcile(rows);
    expect(or).toMatchObject({
      upstream: 'openrouter',
      spent: 20 * USD,
      expected: 20 * USD,
      gap: 0,
      hours: 2,
    });
    expect(gapLevel(or!)).toBe('ok');
  });

  it('warns about a small unbilled spend and stops sales on a large one', () => {
    const small = reconcile([
      snap(1, { or_usage: 0 }),
      snap(2, { or_usage: 13 * USD, billed_or: 12 * USD }),
    ])[0]!;
    expect(small.gap).toBe(3 * USD);
    expect(gapLevel(small)).toBe('warn');

    const leak = reconcile([
      snap(1, { or_usage: 0 }),
      snap(2, { or_usage: 60 * USD, billed_or: 12 * USD }),
    ])[0]!;
    expect(gapLevel(leak)).toBe('stop');

    // Someone spending on the key while no customer used it: all of it is unbilled.
    const stolen = reconcile([snap(1, { or_usage: 0 }), snap(2, { or_usage: 25 * USD })])[0]!;
    expect(gapLevel(stolen)).toBe('stop');
  });

  it('leaves out an hour in which fal was topped up, and an hour OpenRouter could not be read', () => {
    const rows = [
      snap(1, { fal_balance: 50 * USD, or_usage: 0 }),
      snap(2, { fal_balance: 40 * USD, billed_fal: 12 * USD, or_usage: null, billed_or: 6 * USD }),
      snap(3, {
        fal_balance: 90 * USD,
        billed_fal: 6 * USD,
        or_usage: 5 * USD,
        billed_or: 6 * USD,
      }),
      snap(4, {
        fal_balance: 85 * USD,
        billed_fal: 6 * USD,
        or_usage: 10 * USD,
        billed_or: 6 * USD,
      }),
    ];
    const [or, fal] = reconcile(rows);
    expect(fal).toMatchObject({ spent: 15 * USD, expected: 15 * USD, hours: 2 });
    expect(or).toMatchObject({ spent: 5 * USD, expected: 5 * USD, hours: 1 });
  });

  it('takes the markup off what was billed', () => {
    expect(costOf(1_200_000)).toBeCloseTo(1_000_000);
  });
});

describe('alerts', () => {
  it('warns below two weeks of spend and is critical below a day', () => {
    expect(balanceAlerts('fal', null, 0, 0)).toEqual([]);
    expect(balanceAlerts('fal', 50 * USD, 7 * USD, 1 * USD)).toEqual([]);
    expect(balanceAlerts('fal', 8 * USD, 0, 0)[0]?.level).toBe('warn');
    expect(balanceAlerts('openrouter', 30 * USD, 20 * USD, 3 * USD)[0]?.level).toBe('warn');
    expect(balanceAlerts('openrouter', 2.5 * USD, 20 * USD, 3 * USD)[0]?.level).toBe('critical');
  });

  it('flags an hour far above the weekly average', () => {
    expect(spikeAlert(10 * USD, 0)).toBeNull();
    expect(spikeAlert(30 * USD, 10 * USD)).toBeNull();
    expect(spikeAlert(60 * USD, 10 * USD)?.key).toBe('spend:spike');
  });

  it('sends a new alert, repeats a standing one only after a while, and escalates at once', () => {
    const alert = { key: 'balance:fal', level: 'warn' as const, message: 'x' };
    expect(shouldSend(alert, null, NOW)).toBe(true);
    const sent = { level: 'warn', sent_ts: NOW - 3_600_000, resolved_ts: null };
    expect(shouldSend(alert, sent, NOW)).toBe(false);
    expect(shouldSend(alert, { ...sent, sent_ts: NOW - 13 * 3_600_000 }, NOW)).toBe(true);
    expect(shouldSend({ ...alert, level: 'critical' }, sent, NOW)).toBe(true);
    expect(shouldSend(alert, { ...sent, resolved_ts: NOW - 1 }, NOW)).toBe(true);
  });

  it('posts alerts in the shape each service takes', () => {
    const alerts = [{ key: 'k', level: 'critical' as const, message: 'm' }];
    const ntfy = webhookRequest('https://ntfy.sh/temir-x', 'T', 'body', alerts, 'critical');
    expect(ntfy.headers.priority).toBe('urgent');
    expect(ntfy.body).toBe('body');
    const tg = webhookRequest(
      'https://api.telegram.org/bot123:abc/sendMessage?chat_id=42',
      'T',
      'body',
      alerts,
      'warn',
    );
    expect(tg.url).toBe('https://api.telegram.org/bot123:abc/sendMessage');
    expect(JSON.parse(tg.body)).toMatchObject({ chat_id: '42' });
    const slack = webhookRequest('https://hooks.slack.com/services/x', 'T', 'b', alerts, 'warn');
    expect(JSON.parse(slack.body).text).toContain('*T*');
    const other = webhookRequest('https://example.com/hook', 'T', 'b', alerts, 'warn');
    expect(JSON.parse(other.body).alerts).toHaveLength(1);
  });

  it('writes an alert email whose subject says what happened', () => {
    const one = composeAlert([
      { key: 'balance:fal', level: 'warn', message: 'fal balance is $3.00. Top it up.' },
    ]);
    expect(one.level).toBe('warn');
    expect(one.subject).toBe('Temir: needs a look: fal balance is $3.00');
    const many = composeAlert([
      { key: 'a', level: 'info', message: 'x' },
      { key: 'b', level: 'critical', message: 'y' },
    ]);
    expect(many.level).toBe('critical');
    expect(many.subject).toBe('Temir: act now: 2 alerts');
    expect(many.text).toContain('‼️ y');
    const long = composeAlert([{ key: 'c', level: 'info', message: 'z'.repeat(200) }]);
    expect(long.subject.length).toBeLessThan(130);
  });

  it('reports whether any channel took the alert', async () => {
    const alerts = [{ key: 'hello:x', level: 'info' as const, message: 'hi' }];
    const sent: unknown[] = [];
    const email = (fail: boolean) =>
      ({
        send: async (m: unknown) => {
          if (fail)
            throw Object.assign(new Error('not verified'), { code: 'E_RECIPIENT_NOT_ALLOWED' });
          sent.push(m);
          return { messageId: 'm1' };
        },
      }) as unknown as SendEmail;
    const env = (fail: boolean) =>
      ({
        ALERT_EMAIL_TO: 'op@example.com',
        PUBLIC_URL: 'https://temir.ai',
        EMAIL: email(fail),
      }) as unknown as Env;
    expect(await notify({} as Env, alerts)).toBe(false);
    expect(await notify(env(true), alerts)).toBe(false);
    expect(await notify(env(false), alerts)).toBe(true);
    expect(sent[0]).toMatchObject({
      to: 'op@example.com',
      from: { email: 'alerts@alerts.temir.ai', name: 'Temir alerts' },
      subject: 'Temir: for your information: hi',
    });
  });

  it('sends alert email from the alerts subdomain unless told otherwise', () => {
    expect(alertSender({ PUBLIC_URL: 'https://temir.ai' })).toBe('alerts@alerts.temir.ai');
    expect(alertSender({ PUBLIC_URL: 'https://temir.ai', ALERT_EMAIL_FROM: 'ops@x.io' })).toBe(
      'ops@x.io',
    );
    expect(alertSender({})).toBeNull();
  });
});
