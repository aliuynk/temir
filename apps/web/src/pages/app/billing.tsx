import {
  AlertTriangle,
  CheckCircle2,
  CreditCard,
  ExternalLink,
  ImageIcon,
  Loader2,
  ReceiptText,
  Sparkles,
  Video,
} from 'lucide-react';
import { useEffect, useState, type ReactNode } from 'react';

import { CopyId } from '../../components/catalog';
import {
  Badge,
  Button,
  Callout,
  Card,
  CardHeader,
  Empty,
  Input,
  Spinner,
  cx,
} from '../../components/ui';
import { ago, count, dateTime, usd } from '../../lib/format';
import { navigate, useLocation } from '../../lib/router';
import { useAsync, useSource } from '../../lib/source';
import type { Billing, CreditRow, Generation } from '../../lib/types';
import { ReceiptDrawer } from './common';
import { PageHeader, useBase } from './shell';

const AMOUNTS = [10, 25, 50, 100];

const KINDS: Record<CreditRow['kind'], { label: string; tone: 'good' | 'neutral' | 'bad' }> = {
  topup: { label: 'Top-up', tone: 'good' },
  grant: { label: 'Credit', tone: 'good' },
  refund: { label: 'Refund', tone: 'neutral' },
  dispute: { label: 'Dispute', tone: 'bad' },
  adjust: { label: 'Adjustment', tone: 'neutral' },
  test_topup: { label: 'Test payment', tone: 'neutral' },
  test_refund: { label: 'Test refund', tone: 'neutral' },
  test_dispute: { label: 'Test dispute', tone: 'neutral' },
};

/** The first file a generation produced, for a quick look. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function outputUrl(output: Record<string, any> | null): string | null {
  if (!output) return null;
  const url = output.images?.[0]?.url ?? output.video?.url ?? output.image?.url;
  return typeof url === 'string' && /^https:\/\//.test(url) ? url : null;
}

function Stat({
  label,
  value,
  children,
}: {
  label: string;
  value: ReactNode;
  children?: ReactNode;
}) {
  return (
    <div>
      <div className="text-[13px] text-ink-3">{label}</div>
      <div className="num mt-1 text-[22px] leading-none font-semibold tracking-[-0.02em]">
        {value}
      </div>
      {children && <div className="mt-1.5 text-xs text-ink-3">{children}</div>}
    </div>
  );
}

function TopUp({ billing }: { billing: Billing }) {
  const source = useSource();
  const { min_usd: min, max_usd: max, enabled } = billing.payments;
  const [amount, setAmount] = useState<number>(25);
  const [custom, setCustom] = useState('');
  const [paying, setPaying] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const limit = billing.payments.limit;
  const blocked = limit?.blocked ?? null;
  const value = custom.trim() ? Number(custom.trim().replace(/^\$/, '')) : amount;
  const valid = !blocked && Number.isInteger(value) && value >= min && value <= max;

  const pay = async () => {
    setError(null);
    setPaying(true);
    try {
      const { checkout_url: url } = await source.checkout(value);
      if (url.startsWith('/')) navigate(url);
      else window.location.assign(url);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setPaying(false);
    }
  };

  return (
    <Card className="flex flex-col">
      <CardHeader
        title="Add credit"
        subtitle="Pay once by card. No subscription."
        action={billing.payments.mode === 'test' ? <Badge tone="warn">Test mode</Badge> : undefined}
      />
      <div className="space-y-4 px-5 pb-5">
        <div className="grid grid-cols-4 gap-2">
          {AMOUNTS.map((a) => (
            <button
              key={a}
              type="button"
              disabled={a > max || !!blocked}
              onClick={() => {
                setAmount(a);
                setCustom('');
              }}
              className={cx(
                'num h-10 rounded-[10px] border text-sm font-semibold transition-colors disabled:cursor-not-allowed disabled:opacity-40',
                !custom && amount === a
                  ? 'border-ink bg-ink text-page'
                  : 'border-line bg-surface text-ink-2 hover:border-line-strong',
              )}
            >
              ${a}
            </button>
          ))}
        </div>
        <Input
          value={custom}
          onChange={(e) => setCustom(e.target.value)}
          inputMode="numeric"
          placeholder={
            max >= min
              ? `Other amount, $${min}–${max.toLocaleString('en-US')}`
              : 'No top-up possible right now'
          }
          disabled={!!blocked}
        />
        {blocked && enabled ? (
          <Callout tone="warn" icon={<AlertTriangle className="size-4" />}>
            {blocked}
          </Callout>
        ) : enabled ? (
          <Button
            variant="primary"
            size="lg"
            className="w-full"
            loading={paying}
            disabled={!valid}
            icon={<CreditCard className="size-4" />}
            onClick={() => void pay()}
          >
            {valid ? `Pay $${value.toLocaleString('en-US')}` : 'Choose an amount'}
          </Button>
        ) : (
          <Callout tone="warn" icon={<AlertTriangle className="size-4" />}>
            Card payments are not switched on for this workspace yet.
          </Callout>
        )}
        {error && <Callout tone="bad">{error}</Callout>}
        {billing.payments.mode === 'test' && (
          <p className="rounded-lg bg-warn-wash px-3 py-2 text-xs text-warn-ink">
            Payments run in test mode: no money moves. Pay with card{' '}
            <span className="font-mono">4242 4242 4242 4242</span>, expiry{' '}
            <span className="font-mono">06/32</span>, CVV <span className="font-mono">123</span>.
            Test payments show up as test credit, which buys no model calls.
          </p>
        )}
        <p className="text-xs leading-relaxed text-ink-3">
          Dodo Payments takes the payment as merchant of record and emails the invoice. Tax is added
          at checkout where it applies. The credit lands here as soon as the payment clears.
          {limit && !blocked && (
            <>
              {' '}
              Up to ${limit.window_usd.toLocaleString('en-US')} per {limit.window_days} days
              {limit.used_usd > 0 ? ` ($${limit.used_usd.toLocaleString('en-US')} used)` : ''}
              {limit.tier === 'new' ? '; the limit rises after a month of payments' : ''}.
            </>
          )}
        </p>
      </div>
    </Card>
  );
}

export function BillingPage() {
  const base = useBase();
  const source = useSource();
  const { search } = useLocation();
  const billing = useAsync(() => source.billing(), [source]);
  const generations = useAsync(() => source.generations(), [source]);
  const [openId, setOpenId] = useState<string | null>(null);
  const returned = search.get('topup') === 'done';
  const reload = billing.reload;

  // Back from the payment page: the payment provider confirms within seconds, so look again a
  // few times rather than ask the user to refresh.
  useEffect(() => {
    if (!returned) return;
    reload();
    let n = 0;
    const timer = setInterval(() => {
      reload();
      if (++n >= 10) clearInterval(timer);
    }, 3000);
    return () => clearInterval(timer);
  }, [returned, reload]);

  useEffect(() => {
    const timer = setInterval(() => {
      reload();
      generations.reload();
    }, 30_000);
    return () => clearInterval(timer);
  }, [reload, generations.reload]);

  const data = billing.data;
  if (!data) {
    return (
      <div className="grid h-[60vh] place-items-center">
        {billing.error ? (
          <Callout tone="bad" title="Could not load billing">
            {billing.error.message}
          </Callout>
        ) : (
          <Spinner className="size-5" />
        )}
      </div>
    );
  }

  const monthUsd = data.month.reduce((n, m) => n + m.usd_micros, 0);
  const monthCalls = data.month.reduce((n, m) => n + m.calls, 0);
  const low = data.balance_usd_micros < 1_000_000 && (monthCalls > 0 || data.credits.length > 0);
  const gens = generations.data ?? [];
  const lastTopUp = data.credits.find((c) => c.kind === 'topup' || c.kind === 'grant');

  return (
    <>
      <PageHeader
        title="Billing"
        subtitle="Credit for the models Temir sells. Calls through your own provider keys are never billed here."
        actions={
          <Button icon={<Sparkles className="size-4" />} onClick={() => navigate(`${base}/models`)}>
            Models and prices
          </Button>
        }
      />

      <div className="space-y-4">
        {returned && (
          <Callout
            tone="good"
            icon={<CheckCircle2 className="size-4" />}
            title="Thanks for the payment"
            action={
              <button
                className="text-xs font-medium underline"
                onClick={() => navigate(`${base}/billing`, { replace: true })}
              >
                Dismiss
              </button>
            }
          >
            Your credit appears below once the payment provider confirms it, usually within a few
            seconds.
          </Callout>
        )}
        {data.frozen && (
          <Callout tone="bad" icon={<AlertTriangle className="size-4" />} title="Credit on hold">
            {data.frozen} Calls to Temir models are refused until this is resolved. Your own
            provider keys keep working.
          </Callout>
        )}
        {low && !returned && !data.frozen && (
          <Callout tone="warn" icon={<AlertTriangle className="size-4" />} title="Credit is low">
            Calls to Temir models are refused with 402 when the credit runs out. Your own provider
            keys keep working.
          </Callout>
        )}

        <div className="grid grid-cols-1 gap-4 xl:grid-cols-[minmax(0,1fr)_380px]">
          <div className="space-y-4">
            <Card className="ring-1 ring-accent/20">
              <div className="grid grid-cols-2 gap-6 p-5 sm:grid-cols-4">
                <Stat label="Balance" value={usd(data.balance_usd_micros)}>
                  {data.held_usd_micros > 0
                    ? `${usd(data.held_usd_micros)} held for running jobs`
                    : data.test_usd_micros > 0
                      ? `Plus ${usd(data.test_usd_micros)} from test payments, which buys no calls`
                      : 'Available now'}
                </Stat>
                <Stat label="Spent today" value={usd(data.today.usd_micros)}>
                  {count(data.today.calls)} calls
                </Stat>
                <Stat label="This month" value={usd(monthUsd)}>
                  {count(monthCalls)} calls
                </Stat>
                <Stat label="Last top-up" value={lastTopUp ? usd(lastTopUp.usd_micros) : '—'}>
                  {lastTopUp ? ago(lastTopUp.ts) : 'None yet'}
                </Stat>
              </div>
            </Card>

            <Card>
              <CardHeader title="Spend by model" subtitle="This month, UTC" />
              {data.month.length === 0 ? (
                <Empty icon={<Sparkles className="size-5" />} title="No model calls yet">
                  Point an agent at the Temir base URL with any model from the catalogue.
                </Empty>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[480px] text-[13px]">
                    <thead className="border-y border-line bg-surface-2/60 text-xs text-ink-3">
                      <tr>
                        <th className="px-5 py-2.5 text-left font-medium">Model</th>
                        <th className="px-5 py-2.5 text-right font-medium">Calls</th>
                        <th className="px-5 py-2.5 text-right font-medium">Cost</th>
                        <th className="w-[28%] px-5 py-2.5 font-medium" />
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-line">
                      {data.month.map((m) => (
                        <tr key={m.model}>
                          <td className="px-5 py-2.5 font-mono text-[12.5px]">{m.model}</td>
                          <td className="num px-5 py-2.5 text-right text-ink-2">
                            {count(m.calls)}
                          </td>
                          <td className="num px-5 py-2.5 text-right font-medium">
                            {usd(m.usd_micros)}
                          </td>
                          <td className="px-5 py-2.5">
                            <div className="h-1.5 overflow-hidden rounded-full bg-surface-2">
                              <div
                                className="h-full rounded-full bg-accent"
                                style={{
                                  width: `${monthUsd ? Math.max(2, (m.usd_micros / monthUsd) * 100) : 0}%`,
                                }}
                              />
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </Card>
          </div>

          <TopUp billing={data} />
        </div>

        <Card>
          <CardHeader
            title="Recent generations"
            subtitle="Images and videos, newest first. Failed ones cost nothing."
          />
          {gens.length === 0 ? (
            <Empty icon={<ImageIcon className="size-5" />} title="No generations yet">
              POST /v1/generations with an image or video model to make one.
            </Empty>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[760px] text-[13px]">
                <thead className="border-y border-line bg-surface-2/60 text-xs text-ink-3">
                  <tr>
                    <th className="px-5 py-2.5 text-left font-medium">When</th>
                    <th className="px-5 py-2.5 text-left font-medium">Model</th>
                    <th className="px-5 py-2.5 text-left font-medium">Agent</th>
                    <th className="px-5 py-2.5 text-left font-medium">Status</th>
                    <th className="px-5 py-2.5 text-right font-medium">Size</th>
                    <th className="px-5 py-2.5 text-right font-medium">Cost</th>
                    <th className="px-5 py-2.5" />
                  </tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {gens.slice(0, 20).map((g) => (
                    <GenerationRow key={g.id} g={g} onOpen={() => setOpenId(g.receipt_id)} />
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>

        <Card>
          <CardHeader title="Credit history" subtitle="Top-ups, refunds and adjustments" />
          {data.credits.length === 0 ? (
            <Empty icon={<CreditCard className="size-5" />} title="No credit yet">
              Add credit to start using Temir models. Your first top-up shows up here.
            </Empty>
          ) : (
            <div className="divide-y divide-line border-t border-line">
              {data.credits.map((c) => (
                <div key={c.id} className="flex items-center justify-between gap-4 px-5 py-3">
                  <div className="flex min-w-0 items-center gap-3">
                    <Badge tone={KINDS[c.kind].tone}>{KINDS[c.kind].label}</Badge>
                    <div className="min-w-0">
                      <div className="truncate text-[13px]">{c.note || KINDS[c.kind].label}</div>
                      <div className="text-xs text-ink-3">{dateTime(c.ts)}</div>
                    </div>
                  </div>
                  <div
                    className={cx(
                      'num shrink-0 text-[14px] font-semibold',
                      c.usd_micros >= 0 ? 'text-good-ink' : 'text-bad-ink',
                    )}
                  >
                    {c.usd_micros >= 0 ? '+' : ''}
                    {usd(c.usd_micros)}
                  </div>
                </div>
              ))}
            </div>
          )}
        </Card>
      </div>
      <ReceiptDrawer id={openId} onClose={() => setOpenId(null)} />
    </>
  );
}

function GenerationRow({ g, onOpen }: { g: Generation; onOpen: () => void }) {
  const url = outputUrl(g.output);
  const Icon = g.unit === 'second' ? Video : ImageIcon;
  return (
    <tr>
      <td className="px-5 py-2.5 whitespace-nowrap text-ink-2" title={dateTime(g.created_at)}>
        {ago(Date.parse(g.created_at))}
      </td>
      <td className="px-5 py-2.5">
        <span className="inline-flex items-center gap-2">
          <Icon className="size-3.5 shrink-0 text-ink-3" />
          <CopyId id={g.model} />
        </span>
      </td>
      <td className="px-5 py-2.5 text-ink-2">{g.agent.name}</td>
      <td className="px-5 py-2.5">
        {g.status === 'succeeded' ? (
          <Badge tone="good">Done</Badge>
        ) : g.status === 'failed' ? (
          <Badge tone="bad">
            <span title={g.error ?? undefined}>Failed</span>
          </Badge>
        ) : (
          <Badge tone="accent" icon={<Loader2 className="size-3 animate-spin" />}>
            Running
          </Badge>
        )}
      </td>
      <td className="num px-5 py-2.5 text-right text-ink-2">
        {g.units} {g.unit === 'second' ? 's' : g.units === 1 ? 'image' : 'images'}
      </td>
      <td className="num px-5 py-2.5 text-right font-medium">{usd(Math.round(g.usd * 1e6))}</td>
      <td className="px-5 py-2.5">
        <div className="flex justify-end gap-1">
          {url && (
            <a href={url} target="_blank" rel="noreferrer">
              <Button size="sm" variant="ghost" icon={<ExternalLink className="size-3.5" />}>
                Open
              </Button>
            </a>
          )}
          <Button
            size="sm"
            variant="ghost"
            icon={<ReceiptText className="size-3.5" />}
            onClick={onOpen}
          >
            Receipt
          </Button>
        </div>
      </td>
    </tr>
  );
}
