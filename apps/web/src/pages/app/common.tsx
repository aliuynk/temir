import { verifyReceipt, type SignedReceipt } from 'temir-receipt';
import { ArrowRightLeft, Ban, Check, Download, ExternalLink, FileJson, Link2 } from 'lucide-react';
import { useEffect, useState } from 'react';

import { Tamga } from '../../components/brand';
import { ReceiptPaper, type VerifyState } from '../../components/receipt-paper';
import { Badge, Button, CopyButton, Drawer, Spinner, cx } from '../../components/ui';
import { clock, ms, REASONS, usd } from '../../lib/format';
import { navigate } from '../../lib/router';
import { useSource } from '../../lib/source';
import { MANAGED_ROUTE, type ReceiptRow } from '../../lib/types';

export function DecisionBadge({
  row,
}: {
  row: Pick<ReceiptRow, 'decision' | 'reason' | 'failover'>;
}) {
  if (row.decision === 'deny') {
    return (
      <Badge tone="bad" icon={<Ban className="size-3" />}>
        {REASONS[row.reason!]?.label ?? 'Blocked'}
      </Badge>
    );
  }
  if (row.failover) {
    return (
      <Badge tone="warn" icon={<ArrowRightLeft className="size-3" />}>
        Failover
      </Badge>
    );
  }
  return (
    <Badge tone="good" icon={<Check className="size-3" />}>
      Allowed
    </Badge>
  );
}

export function actionLabel(row: Pick<ReceiptRow, 'route' | 'model' | 'tool' | 'kind'>) {
  if (row.tool) return { main: row.tool, sub: row.route };
  if (row.route === MANAGED_ROUTE)
    return {
      main: row.model ?? 'model',
      sub: row.kind === 'generation' ? 'temir · generation' : 'temir',
    };
  if (row.model) return { main: row.model, sub: row.route };
  return { main: row.kind === 'http' ? 'HTTP call' : 'call', sub: row.route };
}

export function ReceiptsTable({
  rows,
  colors,
  fresh,
  onOpen,
  compact,
}: {
  rows: ReceiptRow[];
  colors: Record<string, string>;
  fresh?: Set<string>;
  onOpen: (id: string) => void;
  compact?: boolean;
}) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[640px] text-[13px]">
        <thead>
          <tr className="text-left text-xs text-ink-3">
            <th className="py-2 pl-5 font-medium">Time</th>
            <th className="py-2 font-medium">Agent</th>
            <th className="py-2 font-medium">Action</th>
            <th className="py-2 font-medium">Decision</th>
            <th className="py-2 text-right font-medium">Cost</th>
            {!compact && <th className="py-2 text-right font-medium">Latency</th>}
            <th className="py-2 pr-5" />
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => {
            const action = actionLabel(row);
            return (
              <tr
                key={row.id}
                onClick={() => onOpen(row.id)}
                className={cx(
                  'group cursor-pointer border-t border-line transition-colors hover:bg-surface-2',
                  fresh?.has(row.id) && 'animate-flash',
                )}
              >
                <td className="num py-2.5 pl-5 text-ink-3">{clock(row.ts)}</td>
                <td className="py-2.5 pr-4">
                  <span className="inline-flex items-center gap-2 font-medium whitespace-nowrap">
                    <Tamga
                      of={row.agent_id}
                      className="size-[18px]"
                      strokeWidth={10}
                      style={{ color: colors[row.agent_id] ?? 'var(--ink-3)' }}
                    />
                    {row.agent_name}
                  </span>
                </td>
                <td className="py-2.5 pr-4 whitespace-nowrap">
                  <span className="font-mono text-[12.5px]">{action.main}</span>
                  <span className="ml-1.5 text-xs text-ink-3">{action.sub}</span>
                </td>
                <td className="py-2.5">
                  <DecisionBadge row={row} />
                </td>
                <td className="num py-2.5 text-right font-medium">
                  {row.decision === 'deny' ? (
                    <span className="text-ink-3">—</span>
                  ) : (
                    usd(row.usd_micros)
                  )}
                </td>
                {!compact && (
                  <td className="num py-2.5 text-right text-ink-3">{ms(row.latency_ms)}</td>
                )}
                <td className="py-2.5 pr-5 text-right">
                  <span className="text-xs text-ink-3 opacity-0 transition-opacity group-hover:opacity-100">
                    View →
                  </span>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

export function openInVerifier(receipt: SignedReceipt) {
  sessionStorage.setItem('temir.verify.input', JSON.stringify(receipt, null, 2));
  navigate('/verify');
}

export function ReceiptDrawer({ id, onClose }: { id: string | null; onClose: () => void }) {
  const source = useSource();
  const [receipt, setReceipt] = useState<SignedReceipt | null>(null);
  const [verify, setVerify] = useState<VerifyState>({ state: 'checking' });
  const [raw, setRaw] = useState(false);

  useEffect(() => {
    if (!id) return;
    let alive = true;
    setReceipt(null);
    setVerify({ state: 'checking' });
    setRaw(false);
    void (async () => {
      const r = await source.receipt(id);
      if (!alive) return;
      setReceipt(r);
      const result = await verifyReceipt(r, await source.keys());
      if (!alive) return;
      setVerify(
        result.ok
          ? { state: 'valid', dev: r.signature.kid.startsWith('dev-') }
          : { state: 'invalid', problems: result.problems },
      );
    })().catch(
      (error: Error) => alive && setVerify({ state: 'invalid', problems: [error.message] }),
    );
    return () => {
      alive = false;
    };
  }, [id, source]);

  const publicUrl =
    receipt && source.mode === 'live'
      ? `${source.issuer}/r/${receipt.payload.ws}/${receipt.payload.id}`
      : null;

  return (
    <Drawer
      open={!!id}
      onClose={onClose}
      width={520}
      title="Receipt"
      subtitle={
        receipt ? <span className="font-mono text-xs">{receipt.payload.id}</span> : 'Loading…'
      }
      footer={
        receipt && (
          <>
            <Button
              size="sm"
              variant="ghost"
              icon={<FileJson className="size-3.5" />}
              onClick={() => setRaw((v) => !v)}
            >
              {raw ? 'Show receipt' : 'Raw JSON'}
            </Button>
            <Button
              size="sm"
              icon={<Download className="size-3.5" />}
              onClick={() => {
                const blob = new Blob([JSON.stringify(receipt, null, 2)], {
                  type: 'application/json',
                });
                const a = document.createElement('a');
                a.href = URL.createObjectURL(blob);
                a.download = `${receipt.payload.id}.json`;
                a.click();
              }}
            >
              Download
            </Button>
            {publicUrl ? (
              <CopyButton value={publicUrl} label="Copy share link" />
            ) : (
              <Button
                size="sm"
                icon={<ExternalLink className="size-3.5" />}
                onClick={() => openInVerifier(receipt)}
              >
                Open in verifier
              </Button>
            )}
          </>
        )
      }
    >
      <div className="grid min-h-full place-items-start justify-center bg-surface-2 px-6 py-8">
        {!receipt ? (
          <Spinner className="mt-20" />
        ) : raw ? (
          <pre className="w-full max-w-[440px] overflow-x-auto border border-line bg-surface p-4 font-mono text-[11.5px] leading-relaxed">
            {JSON.stringify(receipt, null, 2)}
          </pre>
        ) : (
          <div className="flex w-full flex-col items-center gap-5">
            <ReceiptPaper receipt={receipt} verify={verify} className="animate-print" />
            {verify.state === 'invalid' && (
              <ul className="w-full max-w-[380px] list-disc space-y-1 pl-5 text-xs text-bad-ink">
                {verify.problems.map((p) => (
                  <li key={p}>{p}</li>
                ))}
              </ul>
            )}
            <p className="max-w-[380px] text-center text-xs text-ink-3">
              Temir keeps hashes of the request and response, never their content. Anyone holding
              the original payload can prove it matches this receipt.
              {publicUrl && (
                <>
                  {' '}
                  <a
                    className="inline-flex items-center gap-1 text-accent-ink hover:underline"
                    href={publicUrl}
                    target="_blank"
                    rel="noreferrer"
                  >
                    <Link2 className="size-3" /> Public page
                  </a>
                </>
              )}
            </p>
          </div>
        )}
      </div>
    </Drawer>
  );
}
