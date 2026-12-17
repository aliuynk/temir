import { receiptHash, type SignedReceipt } from 'temir-receipt';
import { Check, X } from 'lucide-react';
import { useEffect, useState, type ReactNode } from 'react';

import { dateTime, ms, REASONS, shortHash, usd } from '../lib/format';
import { Lozenge, Tamga } from './brand';
import { cx } from './ui';

export type VerifyState =
  | { state: 'checking' }
  | { state: 'valid'; dev?: boolean }
  | { state: 'invalid'; problems: string[] }
  | { state: 'none' };

/**
 * What a receipt's tamga is drawn from: the hash of the whole signed receipt, the same value
 * the next receipt on the chain stores in `prev`. Change one byte and the mark changes.
 */
export function useReceiptMark(receipt: SignedReceipt): string {
  const [mark, setMark] = useState(receipt.payload.id);
  useEffect(() => {
    let live = true;
    void receiptHash(receipt).then((hash) => live && setMark(hash));
    return () => {
      live = false;
    };
  }, [receipt]);
  return mark;
}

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
      <span className="eyebrow shrink-0 !text-[10px] opacity-60">{label}</span>
      <span className="leader" />
      <span className={cx('min-w-0 truncate text-right', strong && 'font-medium')}>{children}</span>
    </div>
  );
}

const Rule = () => <div className="my-2.5 border-t border-current opacity-20" />;

/** A receipt as Temir shows it: a small slab, ruled, sealed with the tamga of its own hash. */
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
  const mark = useReceiptMark(receipt);
  const day = p.budget.find((b) => b.scope === 'day');
  const denied = p.decision === 'deny';
  const attempts = p.outcome?.attempts ?? [];
  const target = p.action.tool
    ? `${p.action.route} · ${p.action.tool}`
    : `${p.action.method} ${p.action.route}${p.action.target}`;

  return (
    <div
      className={cx(
        'receipt-paper relative w-full max-w-[380px] px-6 font-mono text-[12.5px] leading-[1.45]',
        className,
      )}
    >
      <div className="flex items-start justify-between gap-4">
        <div>
          <div className="bengu flex items-baseline text-[19px] leading-none font-bold tracking-[0.08em]">
            TEMIR
            <Lozenge className="ml-[0.14em] !h-[0.27em] !w-[0.27em] text-[#e5401a]" />
          </div>
          <div className="eyebrow mt-1.5 !text-[10px] opacity-60">Signed receipt</div>
          <div className="mt-2 text-[11px] opacity-70">
            #{String(p.seq).padStart(6, '0')} · {dateTime(p.issued_at)}
          </div>
        </div>
        <span
          key={mark}
          className={cx(
            'grid size-[54px] shrink-0 animate-strike place-items-center border-[1.5px]',
            denied ? 'border-[#e5401a] text-[#e5401a]' : 'border-current',
          )}
          title="This receipt's tamga, drawn from its hash"
        >
          <Tamga of={mark} className="size-[74%]" />
        </span>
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
        <span className="eyebrow !text-[10px] opacity-60">Decision</span>
        <span
          className={cx(
            'bengu inline-flex items-center gap-2 px-2.5 py-1 text-[12px] tracking-[0.13em] uppercase',
            denied ? 'bg-[#e5401a] text-white' : 'border-[1.5px] border-current',
          )}
        >
          {denied ? `Blocked ⁚ ${REASONS[p.reason!]?.short ?? p.reason}` : 'Allowed'}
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
            'bengu mt-4 flex items-center gap-2.5 border-[1.5px] px-3 py-2 text-[12px] tracking-[0.12em] uppercase',
            verify.state === 'valid' && 'border-[#1d6a3e] text-[#1d6a3e]',
            verify.state === 'invalid' && 'border-[#d5381b] bg-[#d5381b] text-white',
            verify.state === 'checking' && 'border-current/30 opacity-60',
          )}
        >
          {verify.state === 'checking' && (
            <>
              <span className="grid size-3.5 place-items-center">
                <span className="spin-lozenge" />
              </span>
              Checking signature
            </>
          )}
          {verify.state === 'valid' && (
            <>
              <Check className="size-4" strokeWidth={2.6} strokeLinecap="square" /> Signature
              verified
              {verify.dev ? ' (development key)' : ''}
            </>
          )}
          {verify.state === 'invalid' && (
            <>
              <X className="size-4" strokeWidth={2.6} strokeLinecap="square" /> Does not verify
            </>
          )}
        </div>
      )}
    </div>
  );
}
