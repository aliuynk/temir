import { MARKUP_BPS } from './catalog';

/**
 * The rules that keep selling models from losing money, as plain functions so they can be
 * tested without a runtime. The Platform object applies them: top-up limits at checkout, and
 * once an hour the reconciliation of what Temir billed against what its upstreams spent.
 *
 * All amounts are integer micro-dollars unless a name says otherwise.
 */

export const DAY_MS = 24 * 3_600_000;
const USD = 1_000_000;

// ─────────────────────────── top-up limits ─────────────────────────

/** Most one top-up can be. A stolen card can buy no more than this in one go. */
export const MAX_TOPUP_USD = 200;
/** Paid top-ups a workspace may make in TOPUP_WINDOW, until it is established. */
export const NEW_WINDOW_USD = 200;
/** The same for an established workspace: paid for 30+ days and never disputed. */
export const ESTABLISHED_WINDOW_USD = 1_000;
export const TOPUP_WINDOW_MS = 30 * DAY_MS;
/** A workspace is established once its first payment is this old, with no dispute since. */
export const ESTABLISHED_AFTER_MS = 30 * DAY_MS;
/** An unpaid checkout counts against the limit for this long (Dodo sessions expire sooner). */
export const CHECKOUT_HOLD_MS = DAY_MS;
/** Unpaid checkouts a workspace may have open at once. */
export const MAX_OPEN_CHECKOUTS = 5;

export interface TopUpAccount {
  /** First paid top-up, in the instance's payment mode. */
  first_paid_at: number | null;
  /** Disputes ever opened on this workspace's payments. */
  disputes: number;
  /** Operator's limit for this workspace, replacing the tiers. */
  limit_micros: number | null;
  /** Credit spending is stopped for this workspace. */
  frozen: string | null;
}

export interface TopUpAllowance {
  /** The 30-day limit that applies. */
  window_micros: number;
  /** Paid in the window plus checkouts still open. */
  used_micros: number;
  /** Most the next top-up can be: the per-top-up limit, or less when the window is nearly used. */
  max_micros: number;
  open_checkouts: number;
  tier: 'new' | 'established' | 'custom' | 'frozen';
  /** Why no top-up is possible now, when that is so. */
  blocked: string | null;
}

/**
 * How much a workspace may add now. A stolen card is the costly case: the credit is spent at
 * the upstreams within hours and the chargeback (plus Dodo's $30 fee) arrives weeks later, so
 * a new workspace can buy only a little, and a workspace with a dispute stays at that level.
 */
export function topUpAllowance(
  account: TopUpAccount,
  paidInWindow: number,
  openCheckouts: { micros: number; count: number },
  now: number,
): TopUpAllowance {
  const established =
    account.disputes === 0 &&
    account.first_paid_at !== null &&
    now - account.first_paid_at >= ESTABLISHED_AFTER_MS;
  const tier: TopUpAllowance['tier'] = account.frozen
    ? 'frozen'
    : account.limit_micros !== null
      ? 'custom'
      : established
        ? 'established'
        : 'new';
  const window =
    account.limit_micros ?? (established ? ESTABLISHED_WINDOW_USD : NEW_WINDOW_USD) * USD;
  const used = paidInWindow + openCheckouts.micros;
  const room = Math.max(0, window - used);
  let blocked: string | null = null;
  if (account.frozen)
    blocked = 'Credit is on hold for this workspace while a payment dispute is reviewed.';
  else if (openCheckouts.count >= MAX_OPEN_CHECKOUTS)
    blocked = 'Too many unpaid checkouts are open. Finish one or try again tomorrow.';
  else if (room < 1 * USD)
    blocked = `This workspace has reached its top-up limit of $${window / USD} per 30 days.`;
  return {
    window_micros: window,
    used_micros: used,
    max_micros: blocked ? 0 : Math.min(MAX_TOPUP_USD * USD, room),
    open_checkouts: openCheckouts.count,
    tier,
    blocked,
  };
}

// ─────────────────────────── reconciliation ────────────────────────

/** One hourly reading. Provider figures are null when they could not be read. */
export interface Snapshot {
  hour: number;
  ts: number;
  /** OpenRouter: what Temir's key has spent, all time. Grows only. */
  or_usage: number | null;
  /** fal: the account's credit left. Falls as Temir spends, jumps when the operator tops up. */
  fal_balance: number | null;
  /** What Temir billed for each upstream's models since the previous reading. */
  billed_or: number;
  billed_fal: number;
}

export interface Reconciliation {
  upstream: 'openrouter' | 'fal';
  /** What the upstream says Temir spent over the readings compared. */
  spent: number;
  /** What it should have spent: Temir's bill for the same calls, less the markup. */
  expected: number;
  /** spent - expected: above zero, Temir paid for calls it did not bill. */
  gap: number;
  /** Hours the comparison covers (pairs of readings where the upstream could be read). */
  hours: number;
}

/** Temir bills at least cost plus the markup, so the bill less the markup bounds the cost. */
export const costOf = (billed: number) => (billed * 10_000) / (10_000 + MARKUP_BPS);

/**
 * Compare what each upstream spent with what Temir billed, over consecutive readings. A pair
 * of readings is skipped for fal when its balance rose (the operator topped it up) and for
 * OpenRouter when usage fell (the key was replaced): the spend in between cannot be told.
 */
export function reconcile(snapshots: Snapshot[]): Reconciliation[] {
  const sorted = [...snapshots].sort((a, b) => a.ts - b.ts);
  const or = { spent: 0, billed: 0, hours: 0 };
  const fal = { spent: 0, billed: 0, hours: 0 };
  for (let i = 1; i < sorted.length; i++) {
    const before = sorted[i - 1]!;
    const after = sorted[i]!;
    if (before.or_usage !== null && after.or_usage !== null && after.or_usage >= before.or_usage) {
      or.spent += after.or_usage - before.or_usage;
      or.billed += after.billed_or;
      or.hours += (after.ts - before.ts) / 3_600_000;
    }
    if (
      before.fal_balance !== null &&
      after.fal_balance !== null &&
      after.fal_balance <= before.fal_balance
    ) {
      fal.spent += before.fal_balance - after.fal_balance;
      fal.billed += after.billed_fal;
      fal.hours += (after.ts - before.ts) / 3_600_000;
    }
  }
  const row = (upstream: 'openrouter' | 'fal', t: typeof or): Reconciliation => {
    const expected = Math.round(costOf(t.billed));
    const hours = Math.round(t.hours * 10) / 10;
    return { upstream, spent: t.spent, expected, gap: t.spent - expected, hours };
  };
  return [row('openrouter', or), row('fal', fal)];
}

/** A gap worth a message: over $1 and over 5% of the expected spend. */
export const GAP_WARN = { micros: 1 * USD, share: 0.05 };
/** A gap that stops sales until the operator looks: over $20 and over 25%. */
export const GAP_STOP = { micros: 20 * USD, share: 0.25 };

export function gapLevel(r: Reconciliation): 'ok' | 'warn' | 'stop' {
  const over = (t: { micros: number; share: number }) =>
    r.gap > t.micros && r.gap > t.share * Math.max(r.expected, 1 * USD);
  if (over(GAP_STOP)) return 'stop';
  if (over(GAP_WARN)) return 'warn';
  return 'ok';
}

// ──────────────────────────── alerts ───────────────────────────────

export interface Alert {
  /** Stable id: the same problem keeps the same key, so it is sent once, not every hour. */
  key: string;
  level: 'info' | 'warn' | 'critical';
  message: string;
}

/** Keep at least this much at each upstream, even before there is any spend to go by. */
export const BALANCE_FLOOR = 10 * USD;

/**
 * Alerts for one upstream's balance: below two weeks of spend (or the floor) is a warning,
 * below one day of spend (or $2) is critical. The upstream refuses calls it cannot pay for,
 * which costs nothing but turns paying customers away.
 */
export function balanceAlerts(
  upstream: 'openrouter' | 'fal',
  balance: number | null,
  spentLastWeek: number,
  spentLastDay: number,
): Alert[] {
  if (balance === null) return [];
  const name = upstream === 'openrouter' ? 'OpenRouter' : 'fal';
  const target = Math.max(BALANCE_FLOOR, 2 * spentLastWeek);
  const critical = Math.max(2 * USD, spentLastDay);
  if (balance < critical)
    return [
      {
        key: `balance:${upstream}`,
        level: 'critical',
        message: `${name} balance is ${usdText(balance)}, less than a day of spend (${usdText(spentLastDay)} in the last 24 hours). Top it up now or calls will start failing.`,
      },
    ];
  if (balance < target)
    return [
      {
        key: `balance:${upstream}`,
        level: 'warn',
        message: `${name} balance is ${usdText(balance)}. Keep at least ${usdText(target)} there (two weeks of spend, at least ${usdText(BALANCE_FLOOR)}).`,
      },
    ];
  return [];
}

/** Hourly spend this far above the week's hourly average, and above $20, is worth a look. */
export const SPIKE = { factor: 5, micros: 20 * USD };

export function spikeAlert(lastHour: number, weekHourlyAverage: number): Alert | null {
  if (lastHour <= SPIKE.micros || lastHour <= SPIKE.factor * weekHourlyAverage) return null;
  return {
    key: 'spend:spike',
    level: 'warn',
    message: `Customers spent ${usdText(lastHour)} on models in the last hour, against ${usdText(weekHourlyAverage)} an hour on average this week.`,
  };
}

/** Send a new alert at once; repeat a standing one after this long. */
export const RESEND_MS = { info: 24 * 3_600_000, warn: 12 * 3_600_000, critical: 3 * 3_600_000 };

export function shouldSend(
  alert: Alert,
  previous: { level: string; sent_ts: number | null; resolved_ts: number | null } | null,
  now: number,
): boolean {
  if (!previous || previous.resolved_ts !== null || previous.sent_ts === null) return true;
  if (alert.level !== previous.level && alert.level === 'critical') return true;
  return now - previous.sent_ts >= RESEND_MS[alert.level];
}

export const usdText = (micros: number) =>
  `${micros < 0 ? '-' : ''}$${(Math.abs(micros) / USD).toFixed(2)}`;
