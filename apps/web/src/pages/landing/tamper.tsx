import {
  createSigner,
  generateSigningJwk,
  signReceipt,
  verifyReceipt,
  type ReceiptPayload,
  type SignedReceipt,
  type Signer,
} from 'temir-receipt';
import { RotateCcw } from 'lucide-react';
import { AnimatePresence, motion, useAnimate, useReducedMotion } from 'motion/react';
import { useEffect, useRef, useState } from 'react';

import { Divider, Lozenge, Tamga } from '../../components/brand';
import { EASE, Reveal } from '../../components/motion';
import { GITHUB_URL } from '../../components/public-nav';
import { ReceiptPaper, useReceiptMark, type VerifyState } from '../../components/receipt-paper';
import { cx } from '../../components/ui';
import { Cta, Heading, SectionHead } from './kit';

type Edit = 'cost' | 'agent' | 'date';

const EDITS: { id: Edit; label: string; apply: (p: ReceiptPayload) => void }[] = [
  {
    id: 'cost',
    label: 'Make it cheaper',
    apply: (p) => {
      p.cost = { ...p.cost, usd_micros: 100 };
    },
  },
  {
    id: 'agent',
    label: 'Blame another agent',
    apply: (p) => {
      p.agent = { ...p.agent, name: 'support-bot' };
    },
  },
  {
    id: 'date',
    label: 'Backdate it a day',
    apply: (p) => {
      p.issued_at = new Date(Date.parse(p.issued_at) - 86_400_000).toISOString();
    },
  },
];

/**
 * A real receipt, signed in this browser, that the visitor may tamper with. The verifier
 * runs on every edit, so the failure they see is the real one, not an animation.
 */
export function Tamper() {
  const signer = useRef<Signer | null>(null);
  const [original, setOriginal] = useState<SignedReceipt | null>(null);
  const [edits, setEdits] = useState<Set<Edit>>(new Set());
  const [shown, setShown] = useState<SignedReceipt | null>(null);
  const [verify, setVerify] = useState<VerifyState>({ state: 'checking' });
  const [scope, animate] = useAnimate();
  const reduce = useReducedMotion();

  useEffect(() => {
    let alive = true;
    void (async () => {
      signer.current = await createSigner(await generateSigningJwk());
      const hex = (n: number) =>
        [...crypto.getRandomValues(new Uint8Array(n))]
          .map((b) => b.toString(16).padStart(2, '0'))
          .join('');
      const payload: ReceiptPayload = {
        v: 'temir.receipt/2',
        id: `rcpt_${hex(11)}`,
        iss: 'https://temir.example.dev',
        ws: 'wACME0000001',
        seq: 41_511,
        prev: `sha256:${hex(32)}`,
        issued_at: new Date().toISOString(),
        agent: { id: 'agt_billing', name: 'billing-ops' },
        action: {
          kind: 'tool',
          route: 'stripe',
          method: 'POST',
          target: '/mcp',
          tool: 'create_refund',
        },
        decision: 'allow',
        outcome: {
          status: 200,
          ok: true,
          latency_ms: 284,
          attempts: [{ route: 'stripe', status: 200, ms: 284 }],
          failover: false,
        },
        cost: { usd_micros: 20_000, basis: 'per_call' },
        budget: [
          {
            scope: 'day',
            limit_usd_micros: 20_000_000,
            spent_before: 6_120_000,
            spent_after: 6_140_000,
          },
        ],
        digests: {
          request: `sha256:${hex(32)}`,
          response: `sha256:${hex(32)}`,
          policy: `sha256:${hex(32)}`,
        },
      };
      const signed = await signReceipt(payload, signer.current);
      if (!alive) return;
      setOriginal(signed);
    })();
    return () => {
      alive = false;
    };
  }, []);

  useEffect(() => {
    if (!original || !signer.current) return;
    let alive = true;
    const payload = structuredClone(original.payload);
    for (const edit of EDITS) if (edits.has(edit.id)) edit.apply(payload);
    const candidate: SignedReceipt = { payload, signature: original.signature };
    setShown(candidate);
    setVerify({ state: 'checking' });
    void verifyReceipt(candidate, signer.current.publicJwk).then((result) => {
      setTimeout(() => {
        if (!alive) return;
        setVerify(result.ok ? { state: 'valid' } : { state: 'invalid', problems: result.problems });
        if (!result.ok && !reduce && scope.current)
          void animate(scope.current, { x: [0, -10, 9, -6, 4, 0] }, { duration: 0.5 });
      }, 280);
    });
    return () => {
      alive = false;
    };
  }, [original, edits, animate, scope, reduce]);

  const tampered = edits.size > 0;
  const toggle = (id: Edit) =>
    setEdits((current) => {
      const next = new Set(current);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  return (
    <section data-nav="dark" className="relative overflow-hidden bg-iron text-[#ece7dd]">
      <div className="mx-auto max-w-[1280px] px-5 pt-6 pb-24 sm:px-8 sm:pb-32">
        <SectionHead no="04" name="Don’t trust us" tone="dark" note="Signed in your browser" />
        <div className="mt-14 grid grid-cols-1 items-start gap-16 sm:mt-20 lg:grid-cols-[minmax(0,1fr)_minmax(0,430px)]">
          <div>
            <Heading plain="Change one detail." felt="Watch it break." tone="dark">
              Receipts are Ed25519 signatures over canonical JSON, chained by hash. This one was
              signed in your browser a moment ago. Edit it: the same open-source verifier an auditor
              would run checks it again, right here.
            </Heading>
            <Reveal delay={0.2}>
              <div className="mt-10 flex flex-wrap gap-2.5">
                {EDITS.map(({ id, label }) => {
                  const on = edits.has(id);
                  return (
                    <button
                      key={id}
                      onClick={() => toggle(id)}
                      aria-pressed={on}
                      className={cx(
                        'bengu inline-flex h-11 items-center gap-2.5 px-4 text-[12.5px] tracking-[0.12em] uppercase transition-colors duration-150',
                        on
                          ? 'bg-heat-bright text-iron'
                          : 'text-[#ece7dd] ring-[1.5px] ring-[#ece7dd]/45 ring-inset hover:ring-[#ece7dd]',
                      )}
                    >
                      <Lozenge className="!h-[7px] !w-[7px]" />
                      {label}
                    </button>
                  );
                })}
                <AnimatePresence>
                  {tampered && (
                    <motion.button
                      initial={{ opacity: 0 }}
                      animate={{ opacity: 1 }}
                      exit={{ opacity: 0 }}
                      onClick={() => setEdits(new Set())}
                      className="bengu inline-flex h-11 items-center gap-2 px-3 text-[12.5px] tracking-[0.12em] text-[#ece7dd]/60 uppercase hover:text-[#ece7dd]"
                    >
                      <RotateCcw className="size-4" strokeLinecap="square" /> Restore
                    </motion.button>
                  )}
                </AnimatePresence>
              </div>
            </Reveal>
            {original && shown && <Marks original={original} shown={shown} />}
            <Reveal delay={0.3}>
              <div className="mt-8 border border-[#ece7dd]/20 font-mono text-[12.5px] leading-[1.85]">
                <div className="overflow-x-auto px-5 py-4">
                  <div className="whitespace-pre text-[#ece7dd]/85">
                    <span className="text-[#ece7dd]/35">$ </span>npx temir-receipt receipt.json
                  </div>
                  <AnimatePresence mode="wait">
                    <motion.div
                      key={verify.state}
                      initial={{ opacity: 0, y: 6 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={{ opacity: 0 }}
                      transition={{ duration: 0.3, ease: EASE }}
                      className="min-h-[3.7em] whitespace-pre-wrap"
                    >
                      {verify.state === 'invalid' ? (
                        <>
                          <span className="text-heat-bright">✗ does not verify</span>
                          {'\n'}
                          <span className="text-[#ece7dd]/45">
                            {'  '}
                            {verify.problems[0]}
                          </span>
                        </>
                      ) : verify.state === 'valid' ? (
                        <>
                          <span className="text-[#ece7dd]">✓ verified</span>
                          <span className="text-[#ece7dd]/45">
                            {'  1 receipt · Ed25519 · signature matches'}
                          </span>
                        </>
                      ) : (
                        <span className="text-[#ece7dd]/45">checking…</span>
                      )}
                    </motion.div>
                  </AnimatePresence>
                </div>
              </div>
            </Reveal>
            <Reveal delay={0.35}>
              <div className="mt-8 flex flex-wrap gap-3">
                <Cta href="/verify" tone="stone" size="md">
                  Open the verifier
                </Cta>
                <Cta
                  href={`${GITHUB_URL}/blob/main/docs/receipt-spec.md`}
                  tone="line-light"
                  size="md"
                >
                  Read the format
                </Cta>
              </div>
            </Reveal>
          </div>
          <Reveal delay={0.15} className="relative flex justify-center lg:justify-end">
            <div ref={scope} className="relative w-full max-w-[430px]">
              {shown && <ReceiptPaper receipt={shown} verify={verify} className="!max-w-none" />}
            </div>
          </Reveal>
        </div>
      </div>
    </section>
  );
}

/**
 * The tamga is drawn from the hash of the whole receipt. Edit the receipt and its hash, and
 * so its mark, are no longer the ones that were signed: forgery you can see at a glance.
 */
function Marks({ original, shown }: { original: SignedReceipt; shown: SignedReceipt }) {
  const signed = useReceiptMark(original);
  const now = useReceiptMark(shown);
  const same = signed === now;
  return (
    <div className="mt-10 flex items-center gap-5">
      <figure className="flex items-center gap-3">
        <span className="grid size-14 place-items-center border-[1.5px] border-[#ece7dd]">
          <Tamga of={signed} className="size-10" />
        </span>
        <figcaption className="eyebrow !text-[10.5px] text-[#ece7dd]/55">
          Mark that
          <br />
          was signed
        </figcaption>
      </figure>
      <Divider className={cx('text-[22px]', same ? 'text-[#ece7dd]/40' : 'text-heat-bright')} />
      <figure className="flex items-center gap-3">
        <span
          key={now}
          className={cx(
            'grid size-14 animate-strike place-items-center border-[1.5px]',
            same ? 'border-[#ece7dd]' : 'border-heat-bright text-heat-bright',
          )}
        >
          <Tamga of={now} className="size-10" />
        </span>
        <figcaption
          className={cx('eyebrow !text-[10.5px]', same ? 'text-[#ece7dd]/55' : 'text-heat-bright')}
        >
          Mark of
          <br />
          this receipt
        </figcaption>
      </figure>
    </div>
  );
}
