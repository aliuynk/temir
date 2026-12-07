import type { SignedReceipt } from 'temir-receipt';
import { BadgeCheck, CircleSlash, Loader2, ShieldAlert } from 'lucide-react';
import type { ReactNode } from 'react';

import { dateTime, ms, REASONS, shortHash, usd } from '../lib/format';
import { cx } from './ui';

export type VerifyState =
  | { state: 'checking' }
  | { state: 'valid'; dev?: boolean }
  | { state: 'invalid'; problems: string[] }
  | { state: 'none' };

function Line({
  label,
  children,
  strong,
}: {
  label: string;
  children: ReactNode;
  strong?: boolean;
}) {
  return (
    <div className="flex items-baseline gap-2 py-[3px]">
      <span className="shrink-0 text-[10.5px] tracking-[0.08em] uppercase opacity-60">{label}</span>
      <span className="leader" />
      <span className={cx('min-w-0 truncate text-right', strong && 'font-semibold')}>
        {children}
      </span>
    </div>
  );
}

const Rule = () => <div className="my-2.5 border-t border-dashed border-current opacity-25" />;

export function ReceiptPaper({
  receipt,
  verify = { state: 'none' },
  className,
}: {
  receipt: SignedReceipt;
  verify?: VerifyState;
  className?: string;
}) {
  const p = receipt.payload;
  const day = p.budget.find((b) => b.scope === 'day');
  const denied = p.decision === 'deny';
  const attempts = p.outcome?.attempts ?? [];
  const target = p.action.tool
    ? `${p.action.route} · ${p.action.tool}`
    : `${p.action.method} ${p.action.route}${p.action.target}`;

  return (
    <div
      className={cx(
        'receipt-paper relative w-full max-w-[380px] px-6 font-mono text-[12.5px] leading-[1.45] shadow-[0_18px_40px_-18px_rgba(0,0,0,0.35)]',
        className,
      )}
    >
      <div className="flex items-start justify-between">
        <div>
          <div className="text-[15px] font-bold tracking-[0.18em]">TEMIR</div>
          <div className="text-[10.5px] tracking-[0.12em] uppercase opacity-60">Signed receipt</div>
        </div>
        <div className="text-right text-[11px] opacity-70">
          <div>#{String(p.seq).padStart(6, '0')}</div>
          <div>{dateTime(p.issued_at)}</div>
        </div>
      </div>
      <Rule />
      <Line label="Agent">{p.agent.name}</Line>
      <Line label="Action">{target}</Line>
      {p.action.model && <Line label="Model">{p.action.model}</Line>}
      {p.usage?.units !== undefined && (
        <Line label={p.usage.unit === 'second' ? 'Seconds' : 'Images'}>
          {p.usage.units.toLocaleString('en-US')}
        </Line>
      )}
      {p.usage && (p.usage.input_tokens !== undefined || p.usage.output_tokens !== undefined) && (
        <Line label="Tokens in/out">
          {(p.usage.input_tokens ?? 0).toLocaleString('en-US')}
          {p.usage.cached_input_tokens
            ? ` +${p.usage.cached_input_tokens.toLocaleString('en-US')}c`
            : ''}{' '}
          / {(p.usage.output_tokens ?? 0).toLocaleString('en-US')}
        </Line>
      )}
      {attempts.length > 1 && (
        <Line label="Failover">
          {attempts.map((a) => `${a.route} ${a.status || a.error}`).join(' → ')}
        </Line>
      )}
      {p.outcome && <Line label="Latency">{ms(p.outcome.latency_ms)}</Line>}
      <Rule />
      <Line label="Cost" strong>
        {usd(p.cost.usd_micros, { precise: true })}
      </Line>
      {day && (
        <Line label="Today">
          {usd(day.spent_after)}
          {day.limit_usd_micros !== null ? ` of ${usd(day.limit_usd_micros)}` : ' · no limit'}
        </Line>
      )}
      <Rule />
      <div className="flex items-center justify-between py-1">
        <span className="text-[10.5px] tracking-[0.08em] uppercase opacity-60">Decision</span>
        <span
          className={cx(
            'rounded-[4px] border-2 px-2 py-0.5 text-[12px] font-bold tracking-[0.12em] uppercase',
            denied ? 'border-[#c42b2c] text-[#c42b2c]' : 'border-[#0b7a1d] text-[#0b7a1d]',
          )}
        >
          {denied ? `Blocked · ${REASONS[p.reason!]?.short ?? p.reason}` : 'Allowed'}
        </span>
      </div>
      <Rule />
      <div className="space-y-0.5 text-[10.5px] opacity-70">
        <div className="truncate">sig Ed25519 · {receipt.signature.kid.slice(0, 18)}…</div>
        <div className="truncate">prev {shortHash(p.prev, 24)}</div>
        {p.digests.request && (
          <div className="truncate">req {shortHash(p.digests.request, 24)}</div>
        )}
        <div className="truncate">id {p.id}</div>
      </div>
      {verify.state !== 'none' && (
        <div
          className={cx(
            'mt-4 flex items-center gap-2 rounded-md border-2 border-dashed px-3 py-2 font-sans text-[13px] font-semibold',
            verify.state === 'valid' && 'border-[#0b7a1d]/60 text-[#0b7a1d]',
            verify.state === 'invalid' && 'border-[#c42b2c]/60 text-[#c42b2c]',
            verify.state === 'checking' && 'border-current/30 opacity-60',
          )}
        >
          {verify.state === 'checking' && (
            <>
              <Loader2 className="size-4 animate-spin" /> Checking signature…
            </>
          )}
          {verify.state === 'valid' && (
            <>
              <BadgeCheck className="size-4" /> Signature verified
              {verify.dev ? ' (development key)' : ''}
            </>
          )}
          {verify.state === 'invalid' && (
            <>
              <ShieldAlert className="size-4" /> Does not verify
            </>
          )}
        </div>
      )}
      {denied && (
        <CircleSlash
          className="pointer-events-none absolute top-16 right-5 size-24 rotate-12 text-[#c42b2c] opacity-[0.07]"
          strokeWidth={1.5}
        />
      )}
    </div>
  );
}
