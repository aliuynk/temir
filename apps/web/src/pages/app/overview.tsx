import {
  AlertTriangle,
  ArrowDownRight,
  ArrowRightLeft,
  ArrowUpRight,
  Ban,
  KeyRound,
  Pause,
  Plus,
  ShieldCheck,
  Sparkles,
} from 'lucide-react';
import { useMemo, useState, type ReactNode } from 'react';

import {
  LegendItem,
  Meter,
  seriesColors,
  Sparkline,
  StackedColumns,
  StackedTable,
  useTween,
} from '../../components/charts';
import {
  Badge,
  Button,
  Callout,
  Card,
  CardHeader,
  Empty,
  Segmented,
  Spinner,
  Switch,
  cx,
} from '../../components/ui';
import { MODEL_SALES } from '../../lib/features';
import { ago, count, hourLabel, usd } from '../../lib/format';
import { Link, navigate } from '../../lib/router';
import { useLiveOverview, useSource } from '../../lib/source';
import type { AgentSummary, Overview as OverviewData } from '../../lib/types';
import { ReceiptDrawer, ReceiptsTable } from './common';
import { PageHeader, useBase } from './shell';

function Tile({
  label,
  value,
  children,
  trend,
  accent,
}: {
  label: string;
  value: ReactNode;
  children?: ReactNode;
  trend?: number[];
  accent?: boolean;
}) {
  if (accent) {
    // The one number that matters most sits on iron, with the heat behind it.
    return (
      <div className="relative flex flex-col justify-between gap-3 overflow-hidden rounded-[18px] bg-iron p-4.5 text-white shadow-[0_20px_40px_-24px_rgb(255_90_31/0.6)] ring-1 ring-white/[0.06]">
        <div
          aria-hidden
          className="pointer-events-none absolute -right-12 -bottom-16 size-44 rounded-full bg-[radial-gradient(closest-side,rgb(255_96_32/0.5),transparent)]"
        />
        <div className="relative">
          <div className="text-[13px] text-white/55">{label}</div>
          <div className="num mt-1.5 text-[32px] leading-none font-semibold tracking-[-0.045em]">
            {value}
          </div>
        </div>
        {trend && <Sparkline values={trend} height={30} tone="molten" className="relative" />}
        {children && <div className="relative text-xs text-white/55">{children}</div>}
      </div>
    );
  }
  return (
    <Card className="flex flex-col justify-between gap-3 p-4.5">
      <div>
        <div className="text-[13px] text-ink-3">{label}</div>
        <div className="num mt-1.5 text-[32px] leading-none font-semibold tracking-[-0.045em]">
          {value}
        </div>
      </div>
      {trend && <Sparkline values={trend} height={30} />}
      {children && <div className="text-xs text-ink-3">{children}</div>}
    </Card>
  );
}

function Delta({
  now,
  before,
  upIsGood = false,
}: {
  now: number;
  before: number;
  upIsGood?: boolean;
}) {
  if (!before) return <span>No spend by this time yesterday</span>;
  const change = (now - before) / before;
  const up = change >= 0;
  const good = up === upIsGood;
  const Icon = up ? ArrowUpRight : ArrowDownRight;
  return (
    <span
      className={cx(
        'inline-flex items-center gap-0.5 font-medium',
        good ? 'text-good-ink' : 'text-current',
      )}
    >
      <Icon className="size-3.5" />
      {Math.abs(change * 100).toFixed(0)}%{' '}
      <span className="font-normal opacity-70">&nbsp;vs this time yesterday</span>
    </span>
  );
}

function Money({ micros }: { micros: number }) {
  const shown = useTween(micros);
  return <>{usd(Math.round(shown))}</>;
}

function Count({ value }: { value: number }) {
  const shown = useTween(value);
  return <>{count(Math.round(shown))}</>;
}

function BudgetRow({
  agent,
  color,
  onToggle,
}: {
  agent: AgentSummary;
  color: string;
  onToggle: (paused: boolean) => void;
}) {
  const base = useBase();
  const limit = agent.policy.daily_usd_micros;
  const ratio = limit ? agent.today_usd_micros / limit : 0;
  return (
    <div className="flex items-center gap-4 px-5 py-3">
      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-2">
          <span className="size-2 shrink-0 rounded-full" style={{ background: color }} />
          <Link
            href={`${base}/agents?open=${agent.id}`}
            className="truncate text-sm font-medium hover:underline"
          >
            {agent.name}
          </Link>
          {agent.status === 'paused' ? (
            <Badge tone="neutral" icon={<Pause className="size-3" />}>
              Paused
            </Badge>
          ) : limit && ratio >= 1 ? (
            <Badge tone="bad" icon={<Ban className="size-3" />}>
              Limit hit
            </Badge>
          ) : limit && ratio >= 0.8 ? (
            <Badge tone="warn" icon={<AlertTriangle className="size-3" />}>
              {Math.round(ratio * 100)}%
            </Badge>
          ) : null}
        </div>
        <Meter className="mt-2" value={agent.today_usd_micros} limit={limit} />
        <div className="num mt-1.5 flex justify-between text-xs text-ink-3">
          <span>
            <span className="font-medium text-ink">{usd(agent.today_usd_micros)}</span>
            {limit !== null ? ` of ${usd(limit)} today` : ' today · no daily limit'}
          </span>
          <span>{agent.last_call_at ? ago(agent.last_call_at) : 'no calls yet'}</span>
        </div>
      </div>
      <Switch
        checked={agent.status === 'active'}
        onChange={(on) => onToggle(!on)}
        label={`${agent.status === 'active' ? 'Pause' : 'Resume'} ${agent.name}`}
      />
    </div>
  );
}

/** Three plain facts under the chart: the busiest hour, the average call and the biggest spender. */
function ChartFacts({ data }: { data: OverviewData }) {
  let peak = data.hourly[0];
  let peakUsd = -1;
  for (const h of data.hourly) {
    const total = Object.values(h.by_agent).reduce((n, v) => n + v, 0);
    if (total > peakUsd) {
      peakUsd = total;
      peak = h;
    }
  }
  const allowed = data.today.calls - data.today.denied;
  const top = [...data.agents].sort((a, b) => b.today_usd_micros - a.today_usd_micros)[0];
  const facts = [
    {
      label: 'Busiest hour',
      value: peak && peakUsd > 0 ? `${hourLabel(peak.hour)} · ${usd(peakUsd)}` : '—',
    },
    {
      label: 'Average call today',
      value: allowed > 0 ? usd(Math.round(data.today.usd_micros / allowed)) : '—',
    },
    {
      label: 'Top spender today',
      value:
        top && top.today_usd_micros > 0
          ? `${top.name} · ${Math.round((top.today_usd_micros / Math.max(1, data.today.usd_micros)) * 100)}%`
          : '—',
    },
  ];
  return (
    <div className="grid grid-cols-3 border-t border-line">
      {facts.map((f, i) => (
        <div key={f.label} className={cx('px-5 py-3', i > 0 && 'border-l border-line')}>
          <div className="text-xs text-ink-3">{f.label}</div>
          <div className="num mt-0.5 truncate text-[13px] font-medium">{f.value}</div>
        </div>
      ))}
    </div>
  );
}

export function OverviewPage() {
  const base = useBase();
  const source = useSource();
  const { data, loading, error, reload, fresh } = useLiveOverview();
  const [view, setView] = useState<'chart' | 'table'>('chart');
  const [openId, setOpenId] = useState<string | null>(null);

  const colors = useMemo(() => seriesColors((data?.agents ?? []).map((a) => a.id)), [data?.agents]);
  const series = useMemo(
    () => (data?.agents ?? []).map((a) => ({ id: a.id, name: a.name, color: colors[a.id]! })),
    [data?.agents, colors],
  );
  const buckets = useMemo(
    () =>
      (data?.hourly ?? []).map((h) => ({
        start: h.hour,
        values: h.by_agent,
        calls: h.calls,
        denied: h.denied,
      })),
    [data?.hourly],
  );

  if (!data) {
    return (
      <div className="grid h-[60vh] place-items-center">
        {error ? (
          <Callout tone="bad" title="Could not load the workspace">
            {error.message}
          </Callout>
        ) : (
          <Spinner className="size-5" />
        )}
      </div>
    );
  }

  const hourlySpend = data.hourly.map((h) => Object.values(h.by_agent).reduce((n, v) => n + v, 0));
  const hourlyCalls = data.hourly.map((h) => h.calls);
  const hourlyDenied = data.hourly.map((h) => h.denied);
  const empty = data.month.calls === 0 && data.agents.length === 0;

  const togglePause = async (agent: AgentSummary, paused: boolean) => {
    await source.updateAgent(agent.id, { status: paused ? 'paused' : 'active' });
    reload();
  };

  return (
    <>
      <PageHeader
        title={data.workspace.name || 'Overview'}
        subtitle={
          <span className="inline-flex items-center gap-2">
            <span className="live-dot" />
            <span className="num">{`Live · today in UTC · ${count(data.today.calls)} calls so far`}</span>
          </span>
        }
        actions={
          <Button
            variant="primary"
            icon={<Plus className="size-4" />}
            onClick={() => navigate(`${base}/agents?new=1`)}
          >
            New agent
          </Button>
        }
      />

      {data.signing.dev && source.mode === 'live' && (
        <div className="mb-5">
          <Callout
            tone="warn"
            icon={<AlertTriangle className="size-4" />}
            title="Receipts are signed with the development key"
          >
            Anyone can forge receipts signed with it. Run{' '}
            <code className="font-mono">pnpm keys</code> and set TEMIR_SIGNING_KEY before you rely
            on them.
          </Callout>
        </div>
      )}

      {empty ? (
        <Card>
          <Empty
            icon={<ShieldCheck className="size-5" />}
            title="No agents yet"
            action={
              <Button variant="primary" onClick={() => navigate(`${base}/connect`)}>
                Connect your first agent
              </Button>
            }
          >
            Add a provider, create an agent with a budget, and point its SDK at Temir. Receipts
            appear here as calls happen.
          </Empty>
        </Card>
      ) : (
        <div className={cx('space-y-4 transition-opacity', loading && 'opacity-95')}>
          <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
            <Tile
              label="Spend today"
              value={<Money micros={data.today.usd_micros} />}
              trend={hourlySpend}
              accent
            >
              <Delta now={data.today.usd_micros} before={data.yesterday.usd_micros} />
            </Tile>
            <Tile label="Month to date" value={<Money micros={data.month.usd_micros} />}>
              {count(data.month.calls)} calls this month
            </Tile>
            <Tile
              label="Calls today"
              value={<Count value={data.today.calls} />}
              trend={hourlyCalls}
            >
              {data.today.errors ? `${data.today.errors} upstream errors` : 'No upstream errors'}
            </Tile>
            <Tile
              label="Blocked today"
              value={<Count value={data.today.denied} />}
              trend={hourlyDenied}
            >
              <span className="inline-flex items-center gap-1">
                <ArrowRightLeft className="size-3" /> {data.today.failovers} rescued by failover
              </span>
            </Tile>
          </div>

          <div className="grid grid-cols-1 gap-4 xl:grid-cols-[minmax(0,1fr)_380px]">
            <Card className="flex flex-col">
              <CardHeader
                title="Spend by agent"
                subtitle="Last 24 hours, per hour"
                action={
                  <Segmented
                    size="sm"
                    value={view}
                    onChange={setView}
                    options={[
                      { value: 'chart', label: 'Chart' },
                      { value: 'table', label: 'Table' },
                    ]}
                  />
                }
              />
              <div className="flex flex-wrap gap-x-4 gap-y-1 px-5 pb-2">
                {series.map((s) => (
                  <LegendItem key={s.id} color={s.color}>
                    {s.name}
                  </LegendItem>
                ))}
              </div>
              <div className="flex-1 px-4 pb-2">
                {view === 'chart' ? (
                  <StackedColumns buckets={buckets} series={series} height={316} />
                ) : (
                  <StackedTable buckets={buckets} series={series} />
                )}
              </div>
              <ChartFacts data={data} />
            </Card>

            <Card className="flex flex-col">
              <CardHeader
                title="Budgets"
                subtitle="Daily limits, reset at 00:00 UTC"
                action={
                  <Link
                    href={`${base}/agents`}
                    className="text-[13px] font-medium text-accent-ink hover:underline"
                  >
                    Manage
                  </Link>
                }
              />
              <div className="divide-y divide-line border-t border-line">
                {data.agents.map((agent) => (
                  <BudgetRow
                    key={agent.id}
                    agent={agent}
                    color={colors[agent.id]!}
                    onToggle={(paused) => void togglePause(agent, paused)}
                  />
                ))}
              </div>
            </Card>
          </div>

          <div className="grid grid-cols-1 gap-4 xl:grid-cols-[minmax(0,1fr)_380px]">
            <Card>
              <CardHeader
                title={
                  <span className="inline-flex items-center gap-2">
                    Live receipts <span className="live-dot" />
                  </span>
                }
                subtitle="Every call, allowed or blocked, signed as it happens"
                action={
                  <Link
                    href={`${base}/receipts`}
                    className="text-[13px] font-medium text-accent-ink hover:underline"
                  >
                    All receipts
                  </Link>
                }
              />
              <ReceiptsTable
                rows={data.recent.slice(0, 12)}
                colors={colors}
                fresh={fresh}
                onOpen={setOpenId}
                compact
              />
            </Card>
            <ProvidersCard data={data} />
          </div>
        </div>
      )}
      <ReceiptDrawer id={openId} onClose={() => setOpenId(null)} />
    </>
  );
}

function ProvidersCard({ data }: { data: OverviewData }) {
  const base = useBase();
  return (
    <Card>
      <CardHeader
        title="Providers"
        subtitle="Today"
        action={
          <Link
            href={`${base}/providers`}
            className="text-[13px] font-medium text-accent-ink hover:underline"
          >
            Manage
          </Link>
        }
      />
      <div className="divide-y divide-line border-t border-line">
        {MODEL_SALES && (
          <Link
            href={`${base}/billing`}
            className="flex items-center justify-between gap-3 px-5 py-2.5 transition-colors hover:bg-surface-2"
          >
            <div className="min-w-0">
              <div className="flex items-center gap-1.5 font-mono text-[13px] font-medium">
                <Sparkles className="size-3.5 text-accent" /> temir
              </div>
              <div className="truncate text-xs text-ink-3">
                Temir models · {usd(data.credit.balance_usd_micros)} credit left
              </div>
            </div>
            <div className="num shrink-0 text-right text-xs">
              <div className="font-medium text-ink">{usd(data.credit.today_usd_micros)}</div>
              <div className="text-ink-3">today</div>
            </div>
          </Link>
        )}
        {data.routes.map((route) => (
          <div key={route.id} className="flex items-center justify-between gap-3 px-5 py-2.5">
            <div className="min-w-0">
              <div className="truncate font-mono text-[13px] font-medium">{route.id}</div>
              <div className="truncate text-xs text-ink-3">
                {route.config.label ?? route.kind}
                {route.config.fallback.length > 0 &&
                  ` · fails over to ${route.config.fallback.join(', ')}`}
              </div>
            </div>
            <div className="num shrink-0 text-right text-xs">
              <div className="font-medium text-ink">{usd(route.today_usd_micros)}</div>
              <div className="text-ink-3">
                {count(route.today_calls)} calls
                {route.today_failovers > 0 && ` · ${route.today_failovers} failover`}
              </div>
            </div>
          </div>
        ))}
        {data.routes.length === 0 && (
          <p className="px-5 py-6 text-center text-[13px] text-ink-3">No providers yet.</p>
        )}
      </div>
      <div className="flex items-center gap-2 border-t border-line px-5 py-3 text-xs text-ink-3">
        <KeyRound className="size-3" /> Signing key{' '}
        <span className="font-mono text-ink-2">{data.signing.kid.slice(0, 14)}…</span>
      </div>
    </Card>
  );
}
