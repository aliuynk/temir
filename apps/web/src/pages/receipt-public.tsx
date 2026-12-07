import { verifyReceipt, type SignedReceipt } from 'temir-receipt';
import { BadgeCheck, Download, ExternalLink, ShieldCheck } from 'lucide-react';
import { useEffect, useState } from 'react';

import { PublicPage } from '../components/public-nav';
import { ReceiptPaper, type VerifyState } from '../components/receipt-paper';
import { Button, CopyButton, Empty, Spinner } from '../components/ui';
import { fetchJwks, fetchPublicReceipt } from '../lib/api';
import { dateTime, usd } from '../lib/format';
import { navigate } from '../lib/router';

export function PublicReceiptPage({ ws, id }: { ws: string; id: string }) {
  const [receipt, setReceipt] = useState<SignedReceipt | null>(null);
  const [verify, setVerify] = useState<VerifyState>({ state: 'checking' });
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let alive = true;
    void (async () => {
      try {
        const r = await fetchPublicReceipt(ws, id);
        if (!alive) return;
        setReceipt(r);
        const result = await verifyReceipt(r, await fetchJwks());
        if (!alive) return;
        setVerify(
          result.ok
            ? { state: 'valid', dev: r.signature.kid.startsWith('dev-') }
            : { state: 'invalid', problems: result.problems },
        );
      } catch (e) {
        if (alive) setError((e as Error).message);
      }
    })();
    return () => {
      alive = false;
    };
  }, [ws, id]);

  if (error) {
    return (
      <PublicPage>
        <Empty title="Receipt not available">{error}</Empty>
      </PublicPage>
    );
  }

  if (!receipt) {
    return (
      <PublicPage>
        <div className="grid h-80 place-items-center">
          <Spinner />
        </div>
      </PublicPage>
    );
  }

  const p = receipt.payload;
  const url = window.location.href;

  return (
    <PublicPage>
      <div className="grid grid-cols-1 gap-10 md:grid-cols-[minmax(0,1fr)_400px] md:items-start">
        <div className="md:pt-6">
          <div className="inline-flex items-center gap-2 text-[13px] font-medium text-ink-3">
            <ShieldCheck className="size-4 text-accent" /> Signed receipt from {new URL(p.iss).host}
          </div>
          <h1 className="mt-4 text-[36px] leading-[1.08] font-semibold tracking-[-0.04em] text-balance sm:text-[42px]">
            {p.decision === 'deny' ? (
              <>
                Temir blocked a call by <span className="text-accent-ink">{p.agent.name}</span>
              </>
            ) : (
              <>
                <span className="text-accent-ink">{p.agent.name}</span> made a{' '}
                {usd(p.cost.usd_micros, { precise: true })} call
              </>
            )}
          </h1>
          <p className="mt-3 text-[15px] leading-relaxed text-ink-2">
            On {dateTime(p.issued_at)}, through{' '}
            {p.action.tool
              ? `the ${p.action.tool} tool on ${p.action.route}`
              : p.action.model
                ? `${p.action.model} on ${p.action.route}`
                : p.action.route}
            . This page checked the signature in your browser against the key the issuer publishes
            at{' '}
            <a
              className="font-mono text-[13px] text-accent-ink hover:underline"
              href="/.well-known/temir-keys.json"
              target="_blank"
              rel="noreferrer"
            >
              /.well-known/temir-keys.json
            </a>
            .
          </p>
          {verify.state === 'valid' && (
            <div className="mt-6 flex items-start gap-3 rounded-xl border border-good/25 bg-good-wash px-4 py-3 text-[13px] text-good-ink">
              <BadgeCheck className="mt-0.5 size-4 shrink-0" />
              <span>
                Authentic. Nobody, including the issuer, can change a field on this receipt without
                the signature failing.
                {verify.dev &&
                  ' This deployment still uses the public development key, so treat it as a test.'}
              </span>
            </div>
          )}
          <div className="mt-6 flex flex-wrap gap-2">
            <Button
              icon={<Download className="size-4" />}
              onClick={() => {
                const a = document.createElement('a');
                a.href = URL.createObjectURL(
                  new Blob([JSON.stringify(receipt, null, 2)], { type: 'application/json' }),
                );
                a.download = `${p.id}.json`;
                a.click();
              }}
            >
              Download JSON
            </Button>
            <Button
              icon={<ExternalLink className="size-4" />}
              onClick={() => {
                sessionStorage.setItem('temir.verify.input', JSON.stringify(receipt, null, 2));
                navigate('/verify');
              }}
            >
              Check it in the verifier
            </Button>
            <CopyButton value={url} label="Copy link" />
          </div>
          <p className="mt-8 border-t border-line pt-6 text-[13px] leading-relaxed text-ink-3">
            Temir puts spend limits on AI agents and signs a receipt for every call they make. The
            receipt holds hashes of the request and response, never their content.{' '}
            <a href="/" className="font-medium text-ink-2 hover:text-ink">
              Learn more →
            </a>
          </p>
        </div>
        <div className="grid place-items-center rounded-2xl border border-line bg-surface-2 px-6 py-10">
          <ReceiptPaper receipt={receipt} verify={verify} className="animate-print" />
        </div>
      </div>
    </PublicPage>
  );
}
