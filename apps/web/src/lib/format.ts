import type { DenyReason } from 'temir-receipt';

export function usd(micros: number, opts: { precise?: boolean; compact?: boolean } = {}): string {
  const value = micros / 1_000_000;
  const abs = Math.abs(value);
  if (opts.compact && abs >= 1000) {
    return `$${new Intl.NumberFormat('en-US', { notation: 'compact', maximumFractionDigits: 1 }).format(value)}`;
  }
  let digits = 2;
  if (opts.precise) digits = abs < 1 ? 6 : 4;
  else if (abs > 0 && abs < 0.1) digits = abs < 0.0001 ? 6 : 4;
  return `${value < 0 ? '−' : ''}$${abs.toLocaleString('en-US', { minimumFractionDigits: digits, maximumFractionDigits: digits })}`;
}

export function dollarsToMicros(input: string): number | null {
  const trimmed = input.trim().replace(/^\$/, '');
  if (!trimmed) return null;
  const value = Number(trimmed);
  if (!Number.isFinite(value) || value < 0) return NaN;
  return Math.round(value * 1_000_000);
}

export function microsToDollars(micros: number | null): string {
  if (micros === null) return '';
  const value = micros / 1_000_000;
  return String(Number(value.toFixed(6)));
}

export function count(n: number): string {
  if (n >= 10_000)
    return new Intl.NumberFormat('en-US', { notation: 'compact', maximumFractionDigits: 1 }).format(
      n,
    );
  return n.toLocaleString('en-US');
}

export function ago(ts: number, now = Date.now()): string {
  const s = Math.max(0, Math.round((now - ts) / 1000));
  if (s < 5) return 'just now';
  if (s < 60) return `${s}s ago`;
  const m = Math.round(s / 60);
  if (m < 60) return `${m}m ago`;
  const h = Math.round(m / 60);
  if (h < 24) return `${h}h ago`;
  return `${Math.round(h / 24)}d ago`;
}

export function clock(ts: number): string {
  return new Date(ts).toLocaleTimeString('en-GB', {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });
}

export function dateTime(ts: number | string): string {
  return new Date(ts).toLocaleString('en-GB', { dateStyle: 'medium', timeStyle: 'medium' });
}

export function hourLabel(ts: number): string {
  return new Date(ts).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
}

export function ms(value: number | null): string {
  if (value === null) return '—';
  return value >= 1000 ? `${(value / 1000).toFixed(1)}s` : `${value}ms`;
}

export function shortHash(hash: string | null | undefined, n = 10): string {
  if (!hash) return '—';
  const hex = hash.replace(/^sha256:/, '');
  return `${hex.slice(0, n)}…`;
}

export const REASONS: Record<DenyReason, { label: string; short: string }> = {
  budget_exceeded: { label: 'Budget reached', short: 'budget' },
  call_cap_exceeded: { label: 'Over per-call cap', short: 'call cap' },
  route_not_allowed: { label: 'Provider not allowed', short: 'provider' },
  tool_not_allowed: { label: 'Tool not allowed', short: 'tool' },
  agent_paused: { label: 'Agent paused', short: 'paused' },
  unknown_route: { label: 'Unknown provider', short: 'unknown' },
  insufficient_credit: { label: 'Out of credit', short: 'credit' },
  model_not_allowed: { label: 'Model not allowed', short: 'model' },
  unpriced_model: { label: 'No price for model', short: 'unpriced' },
};

export function pct(part: number, whole: number | null): number {
  if (!whole) return 0;
  return Math.min(1, Math.max(0, part / whole));
}
