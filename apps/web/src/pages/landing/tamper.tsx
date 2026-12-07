import {
  createSigner,
  generateSigningJwk,
  signReceipt,
  verifyReceipt,
  type ReceiptPayload,
  type SignedReceipt,
  type Signer,
} from 'temir-receipt';
import { CalendarClock, Coins, RotateCcw, ShieldAlert, ShieldCheck, UserRound } from 'lucide-react';
import { AnimatePresence, motion, useAnimate, useReducedMotion } from 'motion/react';
import { useEffect, useRef, useState } from 'react';

import { EASE, Reveal } from '../../components/motion';
import { GITHUB_URL } from '../../components/public-nav';
import { ReceiptPaper, type VerifyState } from '../../components/receipt-paper';
import { cx } from '../../components/ui';
import { Cta, Heading } from './kit';

type Edit = 'cost' | 'agent' | 'date';

const EDITS: { id: Edit; label: string; icon: typeof Coins; apply: (p: ReceiptPayload) => void }[] =
  [
    {
      id: 'cost',
      label: 'Make it cheaper',
      icon: Coins,
      apply: (p) => {
        p.cost = { ...p.cost, usd_micros: 100 };
      },
    },
    {
      id: 'agent',
      label: 'Blame another agent',
      icon: UserRound,
      apply: (p) => {
        p.agent = { ...p.agent, name: 'support-bot' };
      },
    },
    {
      id: 'date',
      label: 'Backdate it a day',
      icon: CalendarClock,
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
          void animate(
            scope.current,
            { x: [0, -10, 9, -6, 4, 0], rotate: [-2, -3, -1, -2.5, -2] },
            { duration: 0.5 },
          );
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
    <section data-nav="dark" className="grain relative overflow-hidden bg-iron text-white">
      <div
        aria-hidden
        className={cx(
          'pointer-events-none absolute top-1/2 right-[-10%] size-[900px] -translate-y-1/2 rounded-full transition-[background] duration-700',
          verify.state === 'invalid'
            ? 'bg-[radial-gradient(closest-side,rgb(220_60_61/0.22),transparent)]'
            : 'bg-[radial-gradient(closest-side,rgb(83_197_86/0.10),transparent)]',
        )}
      />
      <div className="relative mx-auto grid max-w-[1180px] grid-cols-1 items-center gap-16 px-5 py-28 sm:px-8 sm:py-36 lg:grid-cols-[minmax(0,1fr)_minmax(0,460px)]">
        <div>
          <Heading
            eyebrow="Don’t trust us"
            plain="Change one detail."
            felt="Watch it break."
            tone="dark"
          >
            Receipts are Ed25519 signatures over canonical JSON, chained by hash. This one was
            signed in your browser a moment ago. Edit it: the same open-source verifier an auditor
            would run checks it again, right here.
          </Heading>
          <Reveal delay={0.2}>
            <div className="mt-10 flex flex-wrap gap-2.5">
              {EDITS.map(({ id, label, icon: Icon }) => {
                const on = edits.has(id);
                return (
                  <button
                    key={id}
                    onClick={() => toggle(id)}
                    aria-pressed={on}
                    className={cx(
                      'inline-flex h-11 items-center gap-2 rounded-full px-4.5 text-[14px] font-medium transition-[background,color,box-shadow] duration-300 active:scale-[0.97]',
                      on
                        ? 'bg-[#ff7b7b] text-[#2c1414]'
                        : 'bg-white/[0.07] text-white/85 ring-1 ring-white/12 hover:bg-white/[0.12]',
                    )}
                  >
                    <Icon className="size-4" />
                    {label}
                  </button>
                );
              })}
              <AnimatePresence>
                {tampered && (
                  <motion.button
                    initial={{ opacity: 0, scale: 0.9 }}
                    animate={{ opacity: 1, scale: 1 }}
                    exit={{ opacity: 0, scale: 0.9 }}
                    onClick={() => setEdits(new Set())}
                    className="inline-flex h-11 items-center gap-2 rounded-full bg-white px-4.5 text-[14px] font-medium text-[#121211]"
                  >
                    <RotateCcw className="size-4" /> Restore
                  </motion.button>
                )}
              </AnimatePresence>
            </div>
          </Reveal>
          <Reveal delay={0.3}>
            <div className="mt-10 overflow-hidden rounded-[22px] bg-white/[0.035] font-mono text-[12.5px] leading-[1.85] ring-1 ring-white/[0.08]">
              <div className="overflow-x-auto px-5 py-4">
                <div className="whitespace-pre text-white/85">
                  <span className="text-white/35">$ </span>npx temir-receipt receipt.json
                </div>
                <AnimatePresence mode="wait">
                  <motion.div
                    key={verify.state}
                    initial={{ opacity: 0, y: 6 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0 }}
                    transition={{ duration: 0.3, ease: EASE }}
                    className="mt-2 whitespace-pre"
                  >
                    {verify.state === 'invalid' ? (
                      <>
                        <span className="text-[#ff8a8a]">✗ does not verify</span>
                        {'\n'}
                        <span className="text-white/45">
                          {'  '}
                          {verify.problems[0]}
                        </span>
                      </>
                    ) : verify.state === 'valid' ? (
                      <>
                        <span className="text-[#66d06a]">✓ verified</span>
                        <span className="text-white/45">
                          {'  1 receipt · Ed25519 · signature matches'}
                        </span>
                      </>
                    ) : (
                      <span className="text-white/45">checking…</span>
                    )}
                  </motion.div>
                </AnimatePresence>
              </div>
            </div>
          </Reveal>
          <Reveal delay={0.35}>
            <div className="mt-8 flex flex-wrap gap-3">
              <Cta href="/verify" tone="light" size="md">
                Open the verifier
              </Cta>
              <Cta href={`${GITHUB_URL}/blob/main/docs/receipt-spec.md`} tone="glass" size="md">
                Read the format
              </Cta>
            </div>
          </Reveal>
        </div>

        <Reveal delay={0.15} className="relative flex justify-center">
          <motion.div ref={scope} style={{ rotate: -2 }} className="relative w-full max-w-[400px]">
            {shown && (
              <ReceiptPaper
                receipt={shown}
                verify={verify}
                className="!max-w-none drop-shadow-[0_40px_50px_rgb(0_0_0/0.55)]"
              />
            )}
            <AnimatePresence>
              {verify.state === 'invalid' && (
                <motion.div
                  initial={{ opacity: 0, scale: 1.6, rotate: -18 }}
                  animate={{ opacity: 1, scale: 1, rotate: -12 }}
                  exit={{ opacity: 0, scale: 0.9 }}
                  transition={{ type: 'spring', stiffness: 380, damping: 18 }}
                  className="pointer-events-none absolute top-[34%] left-1/2 -translate-x-1/2 rounded-lg border-[3px] border-[#c42b2c] px-4 py-2 font-mono text-[20px] font-bold tracking-[0.16em] text-[#c42b2c] uppercase mix-blend-multiply"
                >
                  Tampered
                </motion.div>
              )}
            </AnimatePresence>
          </motion.div>
          <div className="absolute -bottom-12 left-1/2 flex -translate-x-1/2 items-center gap-2 font-mono text-[11.5px] whitespace-nowrap text-white/45">
            {verify.state === 'invalid' ? (
              <ShieldAlert className="size-3.5 text-[#ff8a8a]" />
            ) : (
              <ShieldCheck className="size-3.5 text-[#66d06a]" />
            )}
            {tampered ? 'edited after signing' : 'signed in this browser'}
          </div>
        </Reveal>
      </div>
    </section>
  );
}
