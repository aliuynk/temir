import {
  isSignedReceipt,
  parseReceipts,
  verifyChain,
  verifyCheckpoint,
  type SignedReceipt,
} from 'temir-receipt';
import { Download, Link2, ReceiptText, ShieldCheck, ShieldX, Stamp } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';

import { seriesColors } from '../../components/charts';
import { Button, Callout, Card, Empty, Segmented, Select, Spinner } from '../../components/ui';
import { count, usd } from '../../lib/format';
import { MODEL_SALES } from '../../lib/features';
import { navigate, useLocation } from '../../lib/router';
import { useAsync, useLive, useSource } from '../../lib/source';
import { MANAGED_ROUTE, type ReceiptQuery, type ReceiptRow } from '../../lib/types';
import { ReceiptDrawer, ReceiptsTable } from './common';
import { PageHeader, useBase } from './shell';

type Decision = 'all' | 'allow' | 'deny';

function download(name: string, text: string, type = 'application/json') {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([text], { type }));
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

type ChainState =
  | { state: 'idle' }
  | { state: 'checking' }
  | {
      state: 'done';
      ok: boolean;
      count: number;
      usd: number;
      denied: number;
      first: number | null;
      last: number | null;
      problems: string[];
    };

export function ReceiptsPage() {
  const base = useBase();
  const source = useSource();
  const { search } = useLocation();
  const agent = search.get('agent') ?? '';
  const route = search.get('route') ?? '';
  const decision = (search.get('decision') as Decision | null) ?? 'all';
  const openId = search.get('open');

  const overview = useAsync(() => source.overview(), [source]);
  const agents = overview.data?.agents ?? [];
  const routes = overview.data?.routes ?? [];
  const colors = useMemo(() => seriesColors(agents.map((a) => a.id)), [agents]);

  const [rows, setRows] = useState<ReceiptRow[] | null>(null);
  const [next, setNext] = useState<number | null>(null);
  const [loadingMore, setLoadingMore] = useState(false);
  const [fresh, setFresh] = useState<Set<string>>(new Set());
  const [chain, setChain] = useState<ChainState>({ state: 'idle' });
  const [error, setError] = useState<string | null>(null);

  const query: ReceiptQuery = useMemo(
    () => ({
      agent: agent || undefined,
      route: route || undefined,
      decision: decision === 'all' ? undefined : decision,
      limit: 50,
    }),
    [agent, route, decision],
  );

  useEffect(() => {
    let alive = true;
    setRows(null);
    source.receipts(query).then(
      (page) => {
        if (!alive) return;
        setRows(page.rows);
        setNext(page.next);
      },
      (e: Error) => alive && setError(e.message),
    );
    return () => {
      alive = false;
    };
  }, [source, query]);

  useLive((row) => {
    if (query.agent && row.agent_id !== query.agent) return;
    if (query.route && row.route !== query.route) return;
    if (query.decision && row.decision !== query.decision) return;
    setRows((current) => (current ? [row, ...current.filter((r) => r.id !== row.id)] : current));
    setFresh((set) => new Set(set).add(row.id));
  });

  const setFilter = (key: string, value: string) => {
    const params = new URLSearchParams(search);
    if (value && value !== 'all') params.set(key, value);
    else params.delete(key);
    params.delete('open');
    const qs = params.toString();
    navigate(`${base}/receipts${qs ? `?${qs}` : ''}`, { replace: true });
  };

  const setOpen = (id: string | null) => {
    const params = new URLSearchParams(search);
    if (id) params.set('open', id);
    else params.delete('open');
    const qs = params.toString();
    history.replaceState(null, '', `${base}/receipts${qs ? `?${qs}` : ''}`);
    window.dispatchEvent(new PopStateEvent('popstate'));
  };

  const loadMore = async () => {
    if (next === null) return;
    setLoadingMore(true);
    try {
      const page = await source.receipts({ ...query, before: next });
      setRows((current) => [...(current ?? []), ...page.rows]);
      setNext(page.next);
    } finally {
      setLoadingMore(false);
    }
  };

  const verifyAll = async () => {
    setChain({ state: 'checking' });
    try {
      // Checkpoint first, then the export: receipts signed in between are cut off at the checkpoint.
      const checkpoint = await source.checkpoint();
      const all = parseReceipts(await source.exportReceipts()).filter(
        (r): r is SignedReceipt => isSignedReceipt(r) && r.payload.seq <= checkpoint.payload.seq,
      );
      const keys = await source.keys();
      const result = await verifyChain(all, keys);
      const cp = await verifyCheckpoint(checkpoint, keys, result);
      setChain({
        state: 'done',
        ok: result.ok && cp.ok,
        count: result.count,
        usd: result.totals.usd_micros,
        denied: result.totals.denied,
        first: result.first_seq,
        last: result.last_seq,
        problems: [...result.problems, ...cp.problems].slice(0, 6),
      });
    } catch (e) {
      setChain({
        state: 'done',
        ok: false,
        count: 0,
        usd: 0,
        denied: 0,
        first: null,
        last: null,
        problems: [(e as Error).message],
      });
    }
  };

  return (
    <>
      <PageHeader
        title="Receipts"
        subtitle="Every call, signed with Ed25519 and chained to the one before it."
        actions={
          <>
            <Button
              icon={<Stamp className="size-4" />}
              onClick={async () =>
                download(
                  `temir-checkpoint-${Date.now()}.json`,
                  JSON.stringify(await source.checkpoint(), null, 2),
                )
              }
            >
              Checkpoint
            </Button>
            <Button
              icon={<Download className="size-4" />}
              onClick={async () =>
                download(
                  `temir-receipts-${new Date().toISOString().slice(0, 10)}.jsonl`,
                  await source.exportReceipts(),
                  'application/x-ndjson',
                )
              }
            >
              Export JSONL
            </Button>
            <Button
              variant="ink"
              icon={<ShieldCheck className="size-4" />}
              loading={chain.state === 'checking'}
              onClick={verifyAll}
            >
              Verify chain
            </Button>
          </>
        }
      />

      {chain.state === 'done' && (
        <div className="mb-4 animate-rise">
          {chain.ok ? (
            <Callout
              tone="good"
              icon={<ShieldCheck className="size-4" />}
              title={`${count(chain.count)} receipts verified, seq ${chain.first ?? '—'}–${chain.last ?? '—'}`}
              action={
                <button
                  className="text-xs font-medium underline-offset-2 hover:underline"
                  onClick={() => setChain({ state: 'idle' })}
                >
                  Dismiss
                </button>
              }
            >
              Every signature checks out against the published key, no receipt is missing or
              reordered, and the chain ends exactly at the signed checkpoint. Totals:{' '}
              {usd(chain.usd)} spent, {count(chain.denied)} calls blocked. This ran in your browser
              with the open-source verifier.
            </Callout>
          ) : (
            <Callout
              tone="bad"
              icon={<ShieldX className="size-4" />}
              title="The chain did not verify"
            >
              <ul className="list-disc space-y-0.5 pl-4">
                {chain.problems.map((p) => (
                  <li key={p}>{p}</li>
                ))}
              </ul>
            </Callout>
          )}
        </div>
      )}

      <div className="mb-3 flex flex-wrap items-center gap-2">
        <Select
          aria-label="Agent"
          value={agent}
          onChange={(e) => setFilter('agent', e.target.value)}
          className="!w-auto min-w-[150px]"
        >
          <option value="">All agents</option>
          {agents.map((a) => (
            <option key={a.id} value={a.id}>
              {a.name}
            </option>
          ))}
        </Select>
        <Select
          aria-label="Provider"
          value={route}
          onChange={(e) => setFilter('route', e.target.value)}
          className="!w-auto min-w-[150px]"
        >
          <option value="">All providers</option>
          {routes.map((r) => (
            <option key={r.id} value={r.id}>
              {r.config.label ? `${r.config.label} (${r.id})` : r.id}
            </option>
          ))}
          {MODEL_SALES && <option value={MANAGED_ROUTE}>Temir models (temir)</option>}
        </Select>
        <Segmented<Decision>
          value={decision}
          onChange={(v) => setFilter('decision', v)}
          options={[
            { value: 'all', label: 'All' },
            { value: 'allow', label: 'Allowed' },
            { value: 'deny', label: 'Blocked' },
          ]}
        />
        {(agent || route || decision !== 'all') && (
          <Button
            size="sm"
            variant="ghost"
            onClick={() => navigate(`${base}/receipts`, { replace: true })}
          >
            Clear filters
          </Button>
        )}
      </div>

      <Card className="overflow-hidden">
        {error ? (
          <Empty title="Could not load receipts">{error}</Empty>
        ) : !rows ? (
          <div className="grid h-60 place-items-center">
            <Spinner />
          </div>
        ) : rows.length === 0 ? (
          <Empty icon={<ReceiptText className="size-5" />} title="No receipts match">
            {agent || route || decision !== 'all'
              ? 'Try a wider filter.'
              : 'Receipts appear here the moment an agent makes its first call through Temir.'}
          </Empty>
        ) : (
          <>
            <ReceiptsTable rows={rows} colors={colors} fresh={fresh} onOpen={setOpen} />
            <div className="flex items-center justify-between border-t border-line px-5 py-3 text-xs text-ink-3">
              <span className="inline-flex items-center gap-1.5">
                <Link2 className="size-3.5" />
                Showing {count(rows.length)} receipts, newest first
              </span>
              {next !== null && (
                <Button size="sm" loading={loadingMore} onClick={loadMore}>
                  Load older
                </Button>
              )}
            </div>
          </>
        )}
      </Card>
      <ReceiptDrawer id={openId} onClose={() => setOpen(null)} />
    </>
  );
}
