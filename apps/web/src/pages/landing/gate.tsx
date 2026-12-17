import {
  createSigner,
  generateSigningJwk,
  signReceipt,
  verifyReceipt,
  type ReceiptPayload,
  type SignedReceipt,
} from 'temir-receipt';
import {
  animate,
  motion,
  useAnimationFrame,
  useMotionValueEvent,
  useReducedMotion,
  useScroll,
  useTransform,
  type MotionValue,
} from 'motion/react';
import { useEffect, useRef, useState, type ReactNode } from 'react';

import { Divider, Lozenge } from '../../components/brand';
import { ReceiptPaper, type VerifyState } from '../../components/receipt-paper';
import { cx } from '../../components/ui';
import { Cta } from './kit';

/*
 * One night, told by scrolling. Every number here follows from four constants:
 *   the agent has spent $3.41 when the scene opens at 03:12:04,
 *   each retry is one claude-sonnet-5-5 call at $0.0219,
 *   the loop runs 2.5 retries a second,
 *   the daily limit is $10.00.
 * 300 retries take it to $9.98 at about 03:14:04; the next one would cross $10.00, so Temir
 * blocks it (the agent has a per-call cap, so the cost is known up front). Left alone until
 * 07:30 the loop would have made about 38,390 more calls: $840.74 more, $850.72 in all.
 *
 * The staging is the name: spend is heat rising in a gateway, the limit is its lintel, and
 * when the heat reaches it the iron doors shut. The receipt is posted on the closed gate.
 */
const START = 3.41;
const PER_CALL = 0.0219;
const LIMIT = 10;
const LOOP_SECONDS = 120;
const OPEN_SECONDS = 3 * 3600 + 12 * 60 + 4; // 03:12:04
const WAKE_SECONDS = 7 * 3600 + 30 * 60; // 07:30:00
const MAX_RETRIES = Math.floor((LIMIT - START) / PER_CALL + 1e-9); // 300
const FINAL = START + MAX_RETRIES * PER_CALL; // 9.98
const UNCHECKED = 850.72;

/* Scroll windows, as fractions of the scene. */
const W = {
  loop: [0.05, 0.38],
  stop: 0.38,
  post: [0.52, 0.64],
  dawn: [0.8, 0.93],
} as const;

const easeIn = (t: number) => t * t * t;
const clamp01 = (t: number) => Math.min(1, Math.max(0, t));

function clockText(seconds: number) {
  const s = Math.floor(seconds) % 86400;
  const hh = String(Math.floor(s / 3600)).padStart(2, '0');
  const mm = String(Math.floor((s % 3600) / 60)).padStart(2, '0');
  const ss = String(s % 60).padStart(2, '0');
  return `${hh}:${mm}:${ss}`;
}

type Phase = 'running' | 'looping' | 'stopped';

interface Line {
  key: string;
  time: string;
  label: string;
  status: string;
  cost: string;
  tone: 'ok' | 'error' | 'blocked';
}

const IDLE_CALLS = [
  { label: 'claude-sonnet-5-5', status: '200' },
  { label: 'search_web', status: '200' },
  { label: 'claude-sonnet-5-5', status: '200' },
  { label: 'fetch_page', status: '200' },
];
const ROWS = 5;

function linesFor(phase: Phase, retries: number, idleCalls: number, clock: number): Line[] {
  const out: Line[] = [];
  if (phase === 'stopped') {
    out.push({
      key: 'blocked',
      time: clockText(OPEN_SECONDS + LOOP_SECONDS),
      label: `retry ${MAX_RETRIES + 1}`,
      status: '402',
      cost: 'blocked',
      tone: 'blocked',
    });
  }
  for (let i = 0; out.length < ROWS && retries - i > 0; i++) {
    const n = retries - i;
    out.push({
      key: `r${n}`,
      time: clockText(OPEN_SECONDS + (n / MAX_RETRIES) * LOOP_SECONDS),
      label: `retry ${n}`,
      status: 'tool_error',
      cost: `$${PER_CALL.toFixed(4)}`,
      tone: 'error',
    });
  }
  for (let i = 0; out.length < ROWS; i++) {
    const n = idleCalls - i;
    const call = IDLE_CALLS[((n % 4) + 4) % 4]!;
    out.push({
      key: `i${n}`,
      time: clockText(Math.min(clock, OPEN_SECONDS + 30) - i * 1.6),
      label: call.label,
      status: call.status,
      cost: `$${PER_CALL.toFixed(4)}`,
      tone: 'ok',
    });
  }
  return out;
}

/** The deny receipt for the 301st retry, signed for real in this browser. */
function useBlockedReceipt() {
  const [receipt, setReceipt] = useState<SignedReceipt | null>(null);
  const [verify, setVerify] = useState<VerifyState>({ state: 'checking' });
  useEffect(() => {
    let alive = true;
    void (async () => {
      const signer = await createSigner(await generateSigningJwk());
      const hex = (n: number) =>
        [...crypto.getRandomValues(new Uint8Array(n))]
          .map((b) => b.toString(16).padStart(2, '0'))
          .join('');
      const issued = new Date();
      issued.setUTCHours(3, 14, 4, 0);
      const spent = Math.round(FINAL * 1_000_000);
      const payload: ReceiptPayload = {
        v: 'temir.receipt/2',
        id: `rcpt_${hex(11)}`,
        iss: 'https://temir.example.dev',
        ws: 'wACME0000001',
        seq: 41_812,
        prev: `sha256:${hex(32)}`,
        issued_at: issued.toISOString(),
        agent: { id: 'agt_research', name: 'research-agent' },
        action: {
          kind: 'llm',
          route: 'anthropic',
          method: 'POST',
          target: '/v1/messages',
          model: 'claude-sonnet-5-5',
        },
        decision: 'deny',
        reason: 'budget_exceeded',
        cost: { usd_micros: 0, basis: 'none' },
        budget: [
          {
            scope: 'day',
            limit_usd_micros: LIMIT * 1_000_000,
            spent_before: spent,
            spent_after: spent,
          },
        ],
        digests: { request: `sha256:${hex(32)}`, policy: `sha256:${hex(32)}` },
      };
      const signed = await signReceipt(payload, signer);
      const result = await verifyReceipt(signed, signer.publicJwk);
      if (!alive) return;
      setReceipt(signed);
      setVerify(result.ok ? { state: 'valid' } : { state: 'invalid', problems: result.problems });
    })();
    return () => {
      alive = false;
    };
  }, []);
  return { receipt, verify };
}

function Caption({
  progress,
  range,
  first,
  eyebrow,
  plain,
  felt,
}: {
  progress: MotionValue<number>;
  range: [number, number, number, number];
  first?: boolean;
  eyebrow: ReactNode;
  plain: string;
  felt: string;
}) {
  const opacity = useTransform(progress, range, [first ? 1 : 0, 1, 1, 0]);
  const y = useTransform(progress, range, [first ? 0 : 22, 0, 0, -22]);
  return (
    <motion.div style={{ opacity, y }} className="absolute inset-x-0 top-0">
      <div className="eyebrow flex items-center gap-2.5 text-[#ece7dd]/60">
        <Lozenge className="!h-[7px] !w-[7px] text-heat-bright" />
        {eyebrow}
      </div>
      <h2 className="display mt-4 text-[27px] text-[#ece7dd] sm:text-[38px] lg:text-[42px] xl:text-[46px]">
        {plain}
        <span className="block font-light text-[#ece7dd]/50">{felt}</span>
      </h2>
    </motion.div>
  );
}

/** One leaf of the gate: iron, banded, riveted with lozenges. */
function Door({ side, closed }: { side: 'left' | 'right'; closed: boolean }) {
  return (
    <div
      aria-hidden
      className={cx(
        'absolute inset-y-0 w-1/2 bg-iron-2 transition-transform duration-[440ms] ease-[cubic-bezier(0.75,0,0.25,1)]',
        side === 'left'
          ? 'left-0 border-r border-[#ece7dd]/35'
          : 'right-0 border-l border-[#ece7dd]/35',
      )}
      style={{
        transform: closed ? 'none' : `translateX(${side === 'left' ? '-102%' : '102%'})`,
      }}
    >
      {[14, 50, 86].map((top) => (
        <div
          key={top}
          className="absolute inset-x-0 flex -translate-y-1/2 items-center justify-between border-y border-[#ece7dd]/14 px-[9%] py-[5%]"
          style={{ top: `${top}%` }}
        >
          <Lozenge className="!h-[7px] !w-[7px] text-[#ece7dd]/45" />
          <Lozenge className="!h-[7px] !w-[7px] text-[#ece7dd]/45" />
        </div>
      ))}
    </div>
  );
}

export function GateScene() {
  const sceneRef = useRef<HTMLElement>(null);
  const gateRef = useRef<HTMLDivElement>(null);
  const reduce = useReducedMotion();
  const { scrollYProgress: p } = useScroll({
    target: sceneRef,
    offset: ['start start', 'end end'],
  });

  // Text nodes written every frame without re-rendering React.
  const numberRef = useRef<HTMLSpanElement>(null);
  const clockRef = useRef<HTMLSpanElement>(null);
  const levelRef = useRef<HTMLDivElement>(null);
  const retriesRef = useRef<HTMLSpanElement>(null);

  const [phase, setPhase] = useState<Phase>('running');
  const [lines, setLines] = useState<Line[]>(() => linesFor('running', 0, 3, OPEN_SECONDS));
  const sim = useRef({ t0: 0, retries: -1, idle: -1, phase: 'running' as Phase });
  const { receipt, verify } = useBlockedReceipt();

  const post = useTransform(p, [...W.post], [0, 1]);
  const receiptClip = useTransform(post, (v) => `inset(0 0 ${(1 - v) * 100}% 0)`);
  const dawn = useTransform(p, [...W.dawn], [0, 1]);
  const dawnClip = useTransform(dawn, (v) => `inset(${(1 - v) * 100}% 0 0 0)`);

  useAnimationFrame((time) => {
    const s = sim.current;
    if (!s.t0) s.t0 = time;
    const t = (time - s.t0) / 1000;
    const progress = p.get();
    const idleCalls = Math.min(17, Math.floor(t / 1.6));
    const base = START + idleCalls * PER_CALL;
    const k = easeIn(clamp01((progress - W.loop[0]) / (W.loop[1] - W.loop[0])));
    const budgetLeft = Math.floor((LIMIT - base) / PER_CALL + 1e-9);
    const retries = Math.floor(k * budgetLeft + 1e-9);
    const stopped = progress >= W.stop;
    const spent = stopped ? FINAL : base + retries * PER_CALL;
    const nextPhase: Phase = stopped ? 'stopped' : retries > 0 ? 'looping' : 'running';

    const text = `$${spent.toFixed(2)}`;
    if (numberRef.current && numberRef.current.textContent !== text)
      numberRef.current.textContent = text;
    if (levelRef.current) levelRef.current.style.height = `${(spent / LIMIT) * 100}%`;
    const night = stopped
      ? OPEN_SECONDS + LOOP_SECONDS + Math.min(t, 40)
      : OPEN_SECONDS + Math.min(t, 30) + k * LOOP_SECONDS;
    const clock = night + dawn.get() * Math.max(0, WAKE_SECONDS - night);
    if (clockRef.current) clockRef.current.textContent = clockText(clock);
    if (retriesRef.current)
      retriesRef.current.textContent = stopped
        ? `${MAX_RETRIES} retries · the next one blocked`
        : retries > 0
          ? `${retries} retries · still going`
          : 'healthy';

    if (s.phase !== nextPhase) {
      s.phase = nextPhase;
      setPhase(nextPhase);
    }
    const shownRetries = stopped ? MAX_RETRIES : retries;
    if (s.retries !== shownRetries || s.idle !== idleCalls) {
      s.retries = shownRetries;
      s.idle = idleCalls;
      setLines(linesFor(nextPhase, shownRetries, idleCalls + 3, OPEN_SECONDS + t));
    }
  });

  /* The doors meet: one jolt through the gate. */
  useMotionValueEvent(p, 'change', (value) => {
    const previous = p.getPrevious() ?? 0;
    if (previous < W.stop && value >= W.stop && !reduce && gateRef.current) {
      void animate(
        gateRef.current,
        { x: [0, 0, -7, 6, -4, 2, 0] },
        { duration: 0.62, ease: 'easeOut', times: [0, 0.55, 0.65, 0.75, 0.85, 0.93, 1] },
      );
    }
  });

  const closed = phase === 'stopped';

  return (
    <section
      ref={sceneRef}
      data-nav="dark"
      className="relative h-[380vh] bg-iron text-[#ece7dd]"
      aria-label="One night with Temir"
    >
      <div className="sticky top-0 h-[100svh] min-h-[660px] overflow-hidden">
        <div className="mx-auto flex h-full max-w-[1280px] flex-col px-5 pt-[60px] sm:px-8">
          <div className="eyebrow flex items-center justify-between gap-6 border-b border-[#ece7dd]/18 py-4 text-[#ece7dd]/60">
            <span className="flex items-center gap-3">
              <span className="num text-[#ece7dd]">01</span>
              <Divider className="text-[12px] text-heat-bright" />
              One night
            </span>
            <span className="flex items-center gap-3">
              <span className="hidden sm:inline">research-agent</span>
              <Divider className="hidden text-[12px] sm:inline-flex" />
              <span ref={clockRef} className="num text-[15px] tracking-[0.06em] text-[#ece7dd]">
                {clockText(OPEN_SECONDS)}
              </span>
            </span>
          </div>

          <div className="grid min-h-0 flex-1 grid-cols-1 grid-rows-[auto_auto_1fr] gap-x-10 lg:grid-cols-[minmax(0,1fr)_minmax(0,0.9fr)] lg:grid-rows-1">
            {/* The telling, and the instrument readings under it. On a phone the two are
                separate rows with the gate between them. */}
            <div className="contents lg:relative lg:flex lg:min-h-0 lg:flex-col lg:justify-between lg:pt-9 lg:pb-10">
              <div className="relative order-1 mt-5 h-[138px] sm:h-[170px] lg:order-none lg:mt-0 lg:h-[250px]">
                <Caption
                  progress={p}
                  first
                  range={[0, 0.01, 0.3, 0.36]}
                  eyebrow={
                    <>
                      03:12 <Divider className="text-[11px]" /> a tool starts failing
                    </>
                  }
                  plain="Your agent retries."
                  felt="And retries. And retries."
                />
                <Caption
                  progress={p}
                  range={[0.37, 0.41, 0.48, 0.53]}
                  eyebrow={
                    <>
                      03:14 <Divider className="text-[11px]" /> $10.00 limit
                    </>
                  }
                  plain="Temir shuts the gate."
                  felt="Not next month’s invoice. The next call."
                />
                <Caption
                  progress={p}
                  range={[0.54, 0.58, 0.74, 0.79]}
                  eyebrow={
                    <>
                      Ed25519 <Divider className="text-[11px]" /> hash-chained
                    </>
                  }
                  plain="Every call gets a receipt."
                  felt="Anyone can check it. No one can edit it."
                />
              </div>

              <div className="relative order-3 self-end pb-5 lg:order-none lg:self-auto lg:pb-0">
                <div className="flex items-end justify-between gap-6">
                  <div>
                    <div className="eyebrow text-[#ece7dd]/50">Spent today</div>
                    <div
                      className={cx(
                        'bengu num mt-2 text-[52px] leading-[0.9] tracking-[0.01em] transition-colors duration-300 sm:text-[84px] lg:text-[104px]',
                        phase === 'looping' ? 'text-heat-bright' : 'text-[#ece7dd]',
                      )}
                    >
                      <span ref={numberRef}>${START.toFixed(2)}</span>
                    </div>
                  </div>
                  <StatusMark phase={phase} />
                </div>
                <div className="mt-3 font-mono text-[12px] text-[#ece7dd]/50">
                  <span ref={retriesRef}>healthy</span>
                </div>
                <ul className="mt-5 hidden border-t border-[#ece7dd]/18 font-mono text-[12px] lg:block">
                  {lines.map((line, i) => (
                    <li
                      key={line.key}
                      className={cx(
                        'flex items-center gap-4 border-b border-[#ece7dd]/10 py-[7px]',
                        i === 0 && 'animate-rise',
                      )}
                      style={{ opacity: 1 - i * 0.16 }}
                    >
                      <span className="num text-[#ece7dd]/40">{line.time}</span>
                      <span className="min-w-0 flex-1 truncate text-[#ece7dd]/85">
                        {line.label}
                      </span>
                      <span
                        className={cx(
                          'shrink-0',
                          line.tone === 'ok' && 'text-[#ece7dd]/55',
                          line.tone === 'error' && 'text-[#e0a324]',
                          line.tone === 'blocked' && 'bg-heat-bright px-1.5 text-iron',
                        )}
                      >
                        {line.status}
                      </span>
                      <span className="num w-[62px] shrink-0 text-right text-[#ece7dd]/75">
                        {line.cost}
                      </span>
                    </li>
                  ))}
                </ul>
              </div>
            </div>

            {/* The gate. */}
            <div className="relative order-2 flex min-h-0 items-center justify-center pt-9 pb-3 lg:order-none lg:py-10">
              <div
                ref={gateRef}
                className="relative aspect-[0.8] h-[min(31svh,290px)] lg:h-full lg:max-h-[min(64vh,580px)]"
              >
                <div className="eyebrow absolute inset-x-0 -top-7 flex items-center justify-between text-[#ece7dd]/70">
                  <span>Limit $10.00</span>
                  <span className="text-[#ece7dd]/40">a day</span>
                </div>
                <div className="absolute inset-0 overflow-hidden border-[1.5px] border-t-[7px] border-[#ece7dd]">
                  <div
                    aria-hidden
                    className="absolute inset-0 opacity-60"
                    style={{
                      backgroundImage:
                        'linear-gradient(to bottom, rgb(236 231 221 / 0.16) 1px, transparent 1px)',
                      backgroundSize: '100% 10%',
                    }}
                  />
                  <div
                    ref={levelRef}
                    className="absolute inset-x-0 bottom-0 border-t-[1.5px] border-[#ffd9c8] bg-heat-bright"
                    style={{ height: `${(START / LIMIT) * 100}%` }}
                  />
                  <Door side="left" closed={closed} />
                  <Door side="right" closed={closed} />
                  {closed && (
                    <div className="absolute inset-0 grid place-items-center">
                      <div className="flex animate-strike flex-col items-center gap-4 [animation-delay:380ms]">
                        <Lozenge className="!h-[42px] !w-[42px] text-heat-bright" />
                      </div>
                    </div>
                  )}
                  {closed && (
                    <div className="absolute inset-x-0 bottom-[18%] flex animate-rise justify-center [animation-delay:620ms]">
                      <span className="bg-iron px-2 py-1 font-mono text-[11px] text-heat-bright">
                        402 budget_exceeded
                      </span>
                    </div>
                  )}
                </div>
                <div className="absolute -inset-x-[12%] -bottom-[1.5px] h-[1.5px] bg-[#ece7dd]/35" />

                {/* The receipt, posted on the closed gate. */}
                <motion.div
                  style={{ clipPath: receiptClip }}
                  className="pointer-events-none absolute top-[7%] left-1/2 z-10 w-[min(300px,82vw)] -translate-x-1/2 lg:w-[330px]"
                >
                  {receipt && (
                    <ReceiptPaper
                      receipt={receipt}
                      verify={verify}
                      className="!max-w-none !px-5 !text-[11.5px] shadow-[0_30px_60px_-20px_rgb(0_0_0/0.8)]"
                    />
                  )}
                </motion.div>
              </div>
            </div>
          </div>
        </div>

        {/* Morning: the stone comes back up from the floor. */}
        <motion.div
          data-nav="light"
          style={{ clipPath: dawnClip }}
          className="grain absolute inset-0 z-20 bg-stone text-[#14161a]"
        >
          <div className="relative z-10 mx-auto flex h-full max-w-[1280px] flex-col justify-center px-5 pt-[60px] sm:px-8">
            <div className="eyebrow flex items-center gap-2.5 text-[#474a4f]">
              <Lozenge className="!h-[7px] !w-[7px] text-heat" />
              07:30 <Divider className="text-[11px]" /> good morning
            </div>
            <h2 className="display mt-5 text-[40px] sm:text-[72px] lg:text-[104px]">
              You wake up to
              <span className="block">
                a ${FINAL.toFixed(2)} day
                <Lozenge className="ml-[0.1em] !h-[0.24em] !w-[0.24em] text-heat" />
              </span>
            </h2>
            <div className="mt-8 max-w-[620px] border-t-[1.5px] border-[#14161a] font-mono text-[13px] sm:text-[14px]">
              <div className="flex items-baseline justify-between gap-4 border-b border-[#b5afa1] py-3">
                <span>With the gate shut at 03:14</span>
                <span className="num text-[#14161a]">${FINAL.toFixed(2)}</span>
              </div>
              <div className="flex items-baseline justify-between gap-4 border-b border-[#b5afa1] py-3 text-[#696a6b]">
                <span>Left looping until 07:30</span>
                <span className="num line-through decoration-heat decoration-2">
                  ${UNCHECKED.toFixed(2)}
                </span>
              </div>
            </div>
            <div className="mt-9 flex flex-wrap items-center gap-3">
              <Cta href="/start" tone="heat-on-stone">
                Put a limit on your agents
              </Cta>
              <Cta href="/demo" tone="line-on-stone">
                See the dashboard
              </Cta>
            </div>
          </div>
        </motion.div>
      </div>
    </section>
  );
}

function StatusMark({ phase }: { phase: Phase }) {
  return (
    <span
      className={cx(
        'bengu mb-2 inline-flex h-8 shrink-0 items-center gap-2.5 px-3 text-[11.5px] tracking-[0.13em] uppercase transition-colors duration-300',
        phase === 'running' && 'text-[#ece7dd]/70 ring-1 ring-[#ece7dd]/30 ring-inset',
        phase === 'looping' && 'text-heat-bright ring-1 ring-heat-bright ring-inset',
        phase === 'stopped' && 'bg-[#ece7dd] text-iron',
      )}
    >
      <span
        className={cx(
          'lozenge !h-[7px] !w-[7px]',
          phase === 'looping' && 'animate-[lozenge-beat_0.7s_ease-in-out_infinite]',
        )}
      />
      {phase === 'running' ? 'Running' : phase === 'looping' ? 'Looping' : 'Stopped by Temir'}
    </span>
  );
}
