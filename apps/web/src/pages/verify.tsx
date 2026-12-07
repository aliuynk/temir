import {
  createSigner,
  fetchKeys,
  generateSigningJwk,
  isSignedReceipt,
  keysUrl,
  parseReceipts,
  receiptHash,
  signCheckpoint,
  signReceipt,
  verifyChain,
  verifyCheckpoint,
  type ChainCheck,
  type CheckResult,
  type Jwks,
  type ReceiptPayload,
  type SignedReceipt,
} from 'temir-receipt';
import {
  BadgeCheck,
  ChevronRight,
  FileUp,
  FlaskConical,
  Scissors,
  ShieldAlert,
  ShieldCheck,
  Lock,
  PenLine,
} from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';

import { PublicPage } from '../components/public-nav';
import { ReceiptPaper, type VerifyState } from '../components/receipt-paper';
import { Badge, Button, Card, Field, cx } from '../components/ui';
import { DEMO_ISSUER } from '../lib/demo';
import { count, shortHash, usd } from '../lib/format';

const SAMPLE_ISSUER = 'https://sample.temir.invalid';
const LOCAL_KEYS: Record<string, string> = {
  [DEMO_ISSUER]: 'temir.demo.jwks',
  [SAMPLE_ISSUER]: 'temir.sample.jwks',
};

interface Result {
  ok: boolean;
  issuer: string | null;
  keySource: string;
  chain: ChainCheck;
  checkpoint: CheckResult | null;
  receipts: SignedReceipt[];
}

async function resolveKeys(
  issuer: string | null,
  pasted: string,
): Promise<{ keys: Jwks; source: string }> {
  if (pasted.trim()) return { keys: JSON.parse(pasted) as Jwks, source: 'keys you pasted' };
  if (!issuer) throw new Error('These receipts name no issuer. Paste the public keys below.');
  const local = LOCAL_KEYS[issuer];
  if (local) {
    const stored = sessionStorage.getItem(local);
    if (!stored)
      throw new Error(
        'This receipt was signed by an in-browser demo in another tab. Its key only lives in that tab.',
      );
    return {
      keys: JSON.parse(stored) as Jwks,
      source:
        issuer === DEMO_ISSUER
          ? 'the live demo’s key (this browser tab)'
          : 'the sample’s key (this browser tab)',
    };
  }
  return { keys: await fetchKeys(issuer), source: keysUrl(issuer) };
}

/** A public receipt URL (…/r/:ws/:id) becomes the receipt JSON. */
async function expandUrl(text: string): Promise<string> {
  const trimmed = text.trim();
  const m = /^(https?:\/\/[^/\s]+)\/r\/(w[0-9A-Za-z]{11})\/([\w-]+)$/.exec(trimmed);
  if (!m) return text;
  const res = await fetch(`${m[1]}/api/r/${m[2]}/${m[3]}`);
  if (!res.ok) throw new Error(`Could not fetch the receipt (${res.status})`);
  return JSON.stringify(await res.json(), null, 2);
}

async function makeSample(): Promise<{ receipts: string; checkpoint: string }> {
  const signer = await createSigner(await generateSigningJwk());
  sessionStorage.setItem(LOCAL_KEYS[SAMPLE_ISSUER]!, JSON.stringify({ keys: [signer.publicJwk] }));
  const base = Date.now() - 60_000;
  const rows = [
    {
      tool: undefined,
      model: 'gpt-5-mini',
      route: 'openai',
      target: '/chat/completions',
      cost: 881,
      input: 1820,
      output: 213,
    },
    { tool: 'create_refund', model: undefined, route: 'stripe', target: '/mcp', cost: 20_000 },
    {
      tool: undefined,
      model: 'claude-sonnet-5-5',
      route: 'anthropic',
      target: '/v1/messages',
      cost: 21_900,
      input: 6400,
      output: 910,
    },
    { tool: 'delete_repo', model: undefined, route: 'github', target: '/mcp', cost: 0, deny: true },
  ];
  const signed: SignedReceipt[] = [];
  let prev: string | null = null;
  let spent = 0;
  for (const [i, row] of rows.entries()) {
    const charged = row.deny ? 0 : row.cost;
    const payload: ReceiptPayload = {
      v: 'temir.receipt/2',
      id: `rcpt_sample${String(i + 1).padStart(17, '0')}`,
      iss: SAMPLE_ISSUER,
      ws: 'wSAMPLE00001',
      seq: i + 1,
      prev,
      issued_at: new Date(base + i * 9_000).toISOString(),
      agent: { id: 'agt_support', name: 'support-bot' },
      action: {
        kind: row.tool ? 'tool' : 'llm',
        route: row.route,
        method: 'POST',
        target: row.target,
        ...(row.model ? { model: row.model } : {}),
        ...(row.tool ? { tool: row.tool } : {}),
      },
      decision: row.deny ? 'deny' : 'allow',
      ...(row.deny
        ? { reason: 'tool_not_allowed' as const }
        : {
            outcome: {
              status: 200,
              ok: true,
              latency_ms: 400 + i * 130,
              attempts: [{ route: row.route, status: 200, ms: 400 + i * 130 }],
              failover: false,
            },
          }),
      ...(row.input ? { usage: { input_tokens: row.input, output_tokens: row.output } } : {}),
      cost: { usd_micros: charged, basis: row.deny ? 'none' : row.tool ? 'per_call' : 'tokens' },
      budget: [
        {
          scope: 'day',
          limit_usd_micros: 5_000_000,
          spent_before: spent,
          spent_after: spent + charged,
        },
      ],
      digests: { request: `sha256:${'ab'.repeat(32)}`, policy: `sha256:${'cd'.repeat(32)}` },
    };
    spent += charged;
    const receipt = await signReceipt(payload, signer);
    prev = await receiptHash(receipt);
    signed.push(receipt);
  }
  const checkpoint = await signCheckpoint(
    {
      v: 'temir.checkpoint/1',
      iss: SAMPLE_ISSUER,
      ws: 'wSAMPLE00001',
      seq: signed.length,
      head: prev!,
      issued_at: new Date().toISOString(),
      totals: { calls: signed.length, denied: 1, usd_micros: spent },
    },
    signer,
  );
  return {
    receipts: signed.map((r) => JSON.stringify(r)).join('\n'),
    checkpoint: JSON.stringify(checkpoint, null, 2),
  };
}

export function VerifyPage() {
  const [input, setInput] = useState('');
  const [checkpointText, setCheckpointText] = useState('');
  const [keysText, setKeysText] = useState('');
  const [showMore, setShowMore] = useState(false);
  const [result, setResult] = useState<Result | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [selected, setSelected] = useState(0);
  const [dragging, setDragging] = useState(false);

  const run = useCallback(
    async (text = input, cpText = checkpointText) => {
      setBusy(true);
      setError(null);
      setResult(null);
      try {
        const expanded = await expandUrl(text);
        if (expanded !== text) setInput(expanded);
        const items = parseReceipts(expanded);
        if (items.length === 0)
          throw new Error('Paste a receipt, an export or a receipt URL first.');
        const receipts = items.filter(isSignedReceipt);
        const issuer = receipts[0]?.payload.iss ?? null;
        const { keys, source } = await resolveKeys(issuer, keysText);
        const chain = await verifyChain(items, keys);
        const checkpoint = cpText.trim()
          ? await verifyCheckpoint(JSON.parse(cpText), keys, chain)
          : null;
        setResult({
          ok: chain.ok && (checkpoint?.ok ?? true),
          issuer,
          keySource: source,
          chain,
          checkpoint,
          receipts,
        });
        const firstBad = chain.receipts.findIndex((r) => !r.ok);
        setSelected(firstBad >= 0 ? firstBad : 0);
      } catch (e) {
        setError(
          e instanceof SyntaxError ? `That is not valid JSON: ${e.message}` : (e as Error).message,
        );
      } finally {
        setBusy(false);
      }
    },
    [input, checkpointText, keysText],
  );

  useEffect(() => {
    const handoff = sessionStorage.getItem('temir.verify.input');
    if (!handoff) return;
    sessionStorage.removeItem('temir.verify.input');
    setInput(handoff);
    void run(handoff, '');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const loadSample = async () => {
    const sample = await makeSample();
    setInput(sample.receipts);
    setCheckpointText(sample.checkpoint);
    setShowMore(true);
    await run(sample.receipts, sample.checkpoint);
  };

  const tamper = async (mode: 'edit' | 'drop') => {
    const items = parseReceipts(input).filter(isSignedReceipt);
    if (items.length < 2) return;
    const target = Math.min(1, items.length - 1);
    let next: SignedReceipt[];
    if (mode === 'edit') {
      next = items.map((r, i) =>
        i === target
          ? { ...r, payload: { ...r.payload, cost: { ...r.payload.cost, usd_micros: 200 } } }
          : r,
      );
    } else {
      next = items.filter((_, i) => i !== target);
    }
    const text = next.map((r) => JSON.stringify(r)).join('\n');
    setInput(text);
    await run(text);
  };

  const readFiles = async (files: FileList | null) => {
    if (!files?.length) return;
    const texts = await Promise.all([...files].map((f) => f.text()));
    const receiptsText: string[] = [];
    for (const text of texts) {
      if (text.includes('"temir.checkpoint/')) {
        setCheckpointText(text);
        setShowMore(true);
      } else receiptsText.push(text.trim());
    }
    if (receiptsText.length) setInput(receiptsText.join('\n'));
  };

  const current = result?.receipts[selected];
  const currentCheck = result?.chain.receipts[selected];
  const verifyState: VerifyState = !currentCheck
    ? { state: 'none' }
    : currentCheck.ok
      ? { state: 'valid', dev: currentCheck.kid?.startsWith('dev-') }
      : { state: 'invalid', problems: currentCheck.problems };
  const parsedCount = (() => {
    try {
      return parseReceipts(input).filter(isSignedReceipt).length;
    } catch {
      return 0;
    }
  })();

  return (
    <PublicPage wide>
      <div className="mb-8 max-w-[720px]">
        <Badge tone="accent" icon={<Lock className="size-3" />}>
          Runs entirely in your browser
        </Badge>
        <h1 className="display mt-5 text-[44px] sm:text-[60px]">
          Verify Temir receipts.
          <br />
          <span className="serif text-[1.06em] text-ink-3">Trust the math, not us.</span>
        </h1>
        <p className="mt-6 text-[17px] leading-relaxed text-ink-2">
          Paste a receipt, a receipt URL or a whole export. The verifier fetches the issuer’s public
          key and checks every signature, every link in the chain, and, if you add one, that the
          export ends at the signed checkpoint.
        </p>
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,460px)]">
        <div className="space-y-4">
          <Card className="p-5">
            <div
              className={cx(
                'relative rounded-xl transition-colors',
                dragging && 'ring-2 ring-accent ring-offset-2 ring-offset-surface',
              )}
              onDragOver={(e) => {
                e.preventDefault();
                setDragging(true);
              }}
              onDragLeave={() => setDragging(false)}
              onDrop={(e) => {
                e.preventDefault();
                setDragging(false);
                void readFiles(e.dataTransfer.files);
              }}
            >
              <textarea
                value={input}
                onChange={(e) => setInput(e.target.value)}
                spellCheck={false}
                rows={12}
                placeholder={
                  '{"payload": {"v": "temir.receipt/2", …}, "signature": {…}}\n\nor JSON Lines from an export, or https://…/r/w…/rcpt_…'
                }
                className="w-full resize-y rounded-xl border border-line bg-surface-2 p-4 font-mono text-[12px] leading-relaxed text-ink outline-none placeholder:text-ink-3 focus:border-accent focus:ring-3 focus:ring-accent/15"
              />
              {!input && (
                <label className="absolute right-3 bottom-4 inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-line bg-surface px-2.5 py-1.5 text-xs font-medium text-ink-2 hover:text-ink">
                  <FileUp className="size-3.5" /> Choose files
                  <input
                    type="file"
                    multiple
                    accept=".json,.jsonl,.ndjson,application/json"
                    className="hidden"
                    onChange={(e) => void readFiles(e.target.files)}
                  />
                </label>
              )}
            </div>

            <button
              className="mt-3 inline-flex items-center gap-1 text-[13px] font-medium text-ink-2 hover:text-ink"
              onClick={() => setShowMore((v) => !v)}
            >
              <ChevronRight
                className={cx('size-4 transition-transform', showMore && 'rotate-90')}
              />
              Checkpoint and keys
            </button>
            {showMore && (
              <div className="mt-3 grid grid-cols-1 gap-4 sm:grid-cols-2">
                <Field label="Checkpoint" hint="Proves nothing was cut off the end of the export.">
                  <textarea
                    value={checkpointText}
                    onChange={(e) => setCheckpointText(e.target.value)}
                    rows={5}
                    spellCheck={false}
                    placeholder='{"payload": {"v": "temir.checkpoint/1", …}}'
                    className="w-full rounded-[10px] border border-line bg-surface-2 p-3 font-mono text-[11.5px] text-ink outline-none placeholder:text-ink-3 focus:border-accent"
                  />
                </Field>
                <Field
                  label="Public keys (JWKS)"
                  hint="Optional. By default they are fetched from the issuer."
                >
                  <textarea
                    value={keysText}
                    onChange={(e) => setKeysText(e.target.value)}
                    rows={5}
                    spellCheck={false}
                    placeholder='{"keys": [{"kty": "OKP", "crv": "Ed25519", …}]}'
                    className="w-full rounded-[10px] border border-line bg-surface-2 p-3 font-mono text-[11.5px] text-ink outline-none placeholder:text-ink-3 focus:border-accent"
                  />
                </Field>
              </div>
            )}

            <div className="mt-5 flex flex-wrap items-center gap-2">
              <Button
                variant="primary"
                icon={<ShieldCheck className="size-4" />}
                loading={busy}
                onClick={() => void run()}
              >
                Verify
              </Button>
              <Button icon={<FlaskConical className="size-4" />} onClick={() => void loadSample()}>
                Try a sample
              </Button>
              {parsedCount >= 2 && (
                <>
                  <span className="mx-1 h-5 w-px bg-line" />
                  <Button
                    variant="ghost"
                    size="sm"
                    icon={<PenLine className="size-3.5" />}
                    onClick={() => void tamper('edit')}
                  >
                    Change a cost
                  </Button>
                  <Button
                    variant="ghost"
                    size="sm"
                    icon={<Scissors className="size-3.5" />}
                    onClick={() => void tamper('drop')}
                  >
                    Delete a receipt
                  </Button>
                </>
              )}
            </div>
            {error && (
              <p className="mt-4 rounded-lg bg-bad-wash px-3 py-2 text-[13px] text-bad-ink">
                {error}
              </p>
            )}
          </Card>

          {result && (
            <Card className="animate-rise overflow-hidden">
              <div
                className={cx(
                  'flex items-start gap-3 px-5 py-4',
                  result.ok ? 'bg-good-wash' : 'bg-bad-wash',
                )}
              >
                {result.ok ? (
                  <BadgeCheck className="mt-0.5 size-5 text-good-ink" />
                ) : (
                  <ShieldAlert className="mt-0.5 size-5 text-bad-ink" />
                )}
                <div className="min-w-0">
                  <div
                    className={cx(
                      'text-[15px] font-semibold',
                      result.ok ? 'text-good-ink' : 'text-bad-ink',
                    )}
                  >
                    {result.ok
                      ? `${count(result.chain.count)} receipt${result.chain.count === 1 ? '' : 's'} verified`
                      : `Verification failed: ${result.chain.problems.length + (result.checkpoint?.problems.length ?? 0)} problem${result.chain.problems.length + (result.checkpoint?.problems.length ?? 0) === 1 ? '' : 's'}`}
                  </div>
                  <div className="mt-0.5 text-[13px] text-ink-2">
                    {result.ok
                      ? result.checkpoint
                        ? 'Signatures valid, chain unbroken, and it ends exactly at the signed checkpoint.'
                        : result.chain.count > 1
                          ? 'Signatures valid and the chain is unbroken. Add a checkpoint to prove nothing was cut off the end.'
                          : 'The signature is valid for the issuer’s published key.'
                      : 'Something was changed, removed or reordered after signing.'}
                  </div>
                </div>
              </div>
              <dl className="grid grid-cols-2 gap-x-6 gap-y-3 border-t border-line px-5 py-4 text-[13px] sm:grid-cols-4">
                <div>
                  <dt className="text-ink-3">Sequence</dt>
                  <dd className="num mt-0.5 font-medium">
                    {result.chain.first_seq ?? '—'} → {result.chain.last_seq ?? '—'}
                  </dd>
                </div>
                <div>
                  <dt className="text-ink-3">Total cost</dt>
                  <dd className="num mt-0.5 font-medium">{usd(result.chain.totals.usd_micros)}</dd>
                </div>
                <div>
                  <dt className="text-ink-3">Blocked</dt>
                  <dd className="num mt-0.5 font-medium">{count(result.chain.totals.denied)}</dd>
                </div>
                <div>
                  <dt className="text-ink-3">Checkpoint</dt>
                  <dd
                    className={cx(
                      'mt-0.5 font-medium',
                      result.checkpoint && !result.checkpoint.ok && 'text-bad-ink',
                    )}
                  >
                    {result.checkpoint
                      ? result.checkpoint.ok
                        ? 'Matches'
                        : 'Does not match'
                      : 'Not given'}
                  </dd>
                </div>
                <div className="col-span-2 sm:col-span-4">
                  <dt className="text-ink-3">Keys from</dt>
                  <dd className="mt-0.5 truncate font-mono text-[12px]">{result.keySource}</dd>
                </div>
              </dl>
              {(result.chain.problems.length > 0 ||
                (result.checkpoint?.problems.length ?? 0) > 0) && (
                <ul className="space-y-1 border-t border-line px-5 py-4 font-mono text-[12px] text-bad-ink">
                  {[...result.chain.problems, ...(result.checkpoint?.problems ?? [])]
                    .slice(0, 12)
                    .map((p) => (
                      <li key={p}>✗ {p}</li>
                    ))}
                </ul>
              )}
              {result.receipts.length > 1 && (
                <div className="max-h-[320px] overflow-y-auto border-t border-line">
                  {result.receipts.map((r, i) => {
                    const check = result.chain.receipts[i];
                    return (
                      <button
                        key={`${r.payload.id}-${i}`}
                        onClick={() => setSelected(i)}
                        className={cx(
                          'flex w-full items-center gap-3 border-t border-line px-5 py-2 text-left text-[13px] first:border-t-0 hover:bg-surface-2',
                          i === selected && 'bg-surface-2',
                        )}
                      >
                        <span
                          className={cx(
                            'size-2 shrink-0 rounded-full',
                            check?.ok ? 'bg-good' : 'bg-bad',
                          )}
                        />
                        <span className="num w-14 shrink-0 text-ink-3">#{r.payload.seq}</span>
                        <span className="min-w-0 flex-1 truncate">
                          {r.payload.agent.name} ·{' '}
                          <span className="font-mono text-[12px]">
                            {r.payload.action.tool ??
                              r.payload.action.model ??
                              r.payload.action.route}
                          </span>
                        </span>
                        <span className="num text-ink-2">
                          {r.payload.decision === 'deny'
                            ? 'blocked'
                            : usd(r.payload.cost.usd_micros)}
                        </span>
                        <span className="hidden font-mono text-[11px] text-ink-3 sm:inline">
                          {shortHash(check?.hash, 8)}
                        </span>
                      </button>
                    );
                  })}
                </div>
              )}
            </Card>
          )}
        </div>

        <div className="lg:sticky lg:top-6 lg:self-start">
          {current ? (
            <div className="grid place-items-center rounded-2xl border border-line bg-surface-2 px-6 py-10">
              <ReceiptPaper
                key={`${current.payload.id}-${selected}-${verifyState.state}`}
                receipt={current}
                verify={verifyState}
                className="animate-print"
              />
            </div>
          ) : (
            <div className="grid h-full min-h-[420px] place-items-center rounded-2xl border border-dashed border-line-strong px-8 text-center">
              <div>
                <ShieldCheck className="mx-auto size-8 text-ink-3" />
                <p className="mt-3 text-[15px] font-semibold">Nothing to check yet</p>
                <p className="mt-1 text-[13px] text-ink-3">
                  No receipt handy?{' '}
                  <button
                    className="font-medium text-accent-ink hover:underline"
                    onClick={() => void loadSample()}
                  >
                    Try a sample
                  </button>
                  , then tamper with it and watch it fail.
                </p>
              </div>
            </div>
          )}
          <div className="mt-4 rounded-2xl border border-line bg-surface p-5 text-[13px] text-ink-2">
            <div className="font-semibold text-ink">Prefer the command line?</div>
            <pre className="mt-2 overflow-x-auto rounded-lg bg-surface-2 p-3 font-mono text-[12px] text-ink">
              npx temir-receipt export.jsonl --checkpoint cp.json
            </pre>
            <p className="mt-2 text-xs text-ink-3">
              Same checks, same code (MIT). Exit code 0 means every receipt verified.
            </p>
          </div>
        </div>
      </div>
    </PublicPage>
  );
}
