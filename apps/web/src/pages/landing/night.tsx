import {
  createSigner,
  generateSigningJwk,
  signReceipt,
  verifyReceipt,
  type ReceiptPayload,
  type SignedReceipt,
} from 'temir-receipt';
import { Ban, Moon } from 'lucide-react';
import {
  animate,
  motion,
  useAnimationFrame,
  useMotionTemplate,
  useMotionValueEvent,
  useReducedMotion,
  useScroll,
  useTransform,
  type MotionValue,
} from 'motion/react';
import { useEffect, useRef, useState } from 'react';

import { Embers, type EmbersHandle } from '../../components/embers';
import { EASE } from '../../components/motion';
import { ReceiptPaper, type VerifyState } from '../../components/receipt-paper';
import { cx } from '../../components/ui';
import { Cta, Eyebrow } from './kit';

/*
 * One night, told by scrolling. Every number here follows from four constants:
 *   the agent has spent $3.41 when the scene opens at 03:12:04,
 *   each retry is one claude-sonnet-5-5 call at $0.0219,
 *   the loop runs 2.5 retries a second,
 *   the daily limit is $10.00.
 * 300 retries take it to $9.98 at about 03:14:04; the next one would cross $10.00, so Temir
 * blocks it (the agent has a per-call cap, so the cost is known up front). Left alone until
 * 07:30 the loop would have made about 38,390 more calls: $840.74 more, $850.72 in all.
 */
const START = 3.41;
const PER_CALL = 0.0219;
const LIMIT = 10;
const LOOP_SECONDS = 120;
const OPEN_SECONDS = 3 * 3600 + 12 * 60 + 4; // 03:12:04
const WAKE_SECONDS = 7 * 3600 + 30 * 60; // 07:30:00
const MAX_RETRIES = Math.floor((LIMIT - START) / PER_CALL + 1e-9); // 300
const FINAL = START + MAX_RETRIES * PER_CALL; // 9.98

/* Scroll windows, as fractions of the scene. */
const W = {
  introOut: [0.02, 0.11],
  instrumentIn: [0, 0.14],
  loop: [0.14, 0.42],
  stop: 0.42,
  print: [0.55, 0.7],
  dawn: [0.78, 0.9],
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
  for (let i = 0; i < 6 - out.length && retries - i > 0; i++) {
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
  for (let i = 0; out.length < 6; i++) {
    const n = idleCalls - i;
    const call = IDLE_CALLS[((n % 4) + 4) % 4]!;
    out.push({
      key: `i${n}`,
      time: clockText(Math.min(clock, OPEN_SECONDS + 30) - i * 1.6 - (retries ? 0 : 0)),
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
  last,
  eyebrow,
  plain,
  felt,
  children,
}: {
  progress: MotionValue<number>;
  range: [number, number, number, number];
  last?: boolean;
  eyebrow: string;
  plain: string;
  felt: string;
  children?: React.ReactNode;
}) {
  const opacity = useTransform(progress, range, [0, 1, 1, last ? 1 : 0]);
  const y = useTransform(progress, range, [28, 0, 0, last ? 0 : -28]);
  const blur = useTransform(progress, range, [8, 0, 0, last ? 0 : 8]);
  const filter = useMotionTemplate`blur(${blur}px)`;
  const pointerEvents = useTransform(opacity, (o) => (o > 0.5 ? 'auto' : 'none'));
  return (
    <motion.div
      style={{ opacity, y, filter, pointerEvents }}
      className="absolute inset-x-0 top-0 mx-auto max-w-[900px] px-5 text-center"
    >
      <Eyebrow tone="dark" className="justify-center">
        {eyebrow}
      </Eyebrow>
      <h2 className="display mt-4 text-[34px] text-balance text-white sm:text-[48px] lg:text-[56px]">
        {plain}
        <br />
        <span className="serif text-[1.06em] text-white/55">{felt}</span>
      </h2>
      {children}
    </motion.div>
  );
}

export function NightScene() {
  const sceneRef = useRef<HTMLElement>(null);
  const instrumentRef = useRef<HTMLDivElement>(null);
  const postRef = useRef<HTMLDivElement>(null);
  const embersRef = useRef<EmbersHandle>(null);
  const reduce = useReducedMotion();
  const { scrollYProgress: p } = useScroll({
    target: sceneRef,
    offset: ['start start', 'end end'],
  });

  // Text nodes written every frame without re-rendering React.
  const numberRefs = useRef<(HTMLSpanElement | null)[]>([]);
  const clockRef = useRef<HTMLSpanElement>(null);
  const fillRef = useRef<HTMLDivElement>(null);
  const retriesRef = useRef<HTMLSpanElement>(null);

  const [phase, setPhase] = useState<Phase>('running');
  const [lines, setLines] = useState<Line[]>(() => linesFor('running', 0, 3, OPEN_SECONDS));
  const sim = useRef({ t0: 0, retries: -1, idle: -1, phase: 'running' as Phase });

  const { receipt, verify } = useBlockedReceipt();

  /* ---- scroll-linked styles ---- */
  const introOpacity = useTransform(p, [...W.introOut], [1, 0]);
  const introY = useTransform(p, [...W.introOut], [0, -90]);
  const introBlur = useTransform(p, [...W.introOut], [0, 10]);
  const introFilter = useMotionTemplate`blur(${introBlur}px)`;
  const introEvents = useTransform(introOpacity, (o) => (o > 0.5 ? 'auto' : 'none'));

  const lift = useTransform(p, [...W.instrumentIn], [1, 0]);
  const print = useTransform(p, [...W.print], [0, 1]);
  const settle = useTransform(p, [...W.dawn], [0, 1]);
  const instrumentY = useTransform(
    [lift, print, settle] as MotionValue<number>[],
    ([l, pr, st]) => `${(l as number) * 31 - (pr as number) * 3 + (st as number) * 16}vh`,
  );
  const instrumentScale = useTransform(lift, [1, 0], [0.9, 1]);
  const wide = useWide();
  const instrumentX = useTransform(p, [0.5, 0.62], ['0%', wide ? '-11%' : '0%']);
  const instrumentDim = useTransform(p, [...W.dawn], [1, 0.4]);

  const heat = useTransform(p, [0, 0.12, W.loop[1], W.stop + 0.04, 1], [0.12, 0.22, 1, 0.04, 0.03]);
  const glowOpacity = useTransform(heat, [0, 1], [0.35, 1]);
  const glowScale = useTransform(heat, [0, 1], [0.85, 1.25]);
  const hot = useTransform(p, [0.18, 0.3, W.stop, W.stop + 0.015], [0, 1, 1, 0]);
  const cold = useTransform(p, [W.stop, W.stop + 0.02], [0, 1]);
  const white = useTransform([hot, cold] as MotionValue<number>[], ([h, c]) =>
    Math.max(0, 1 - (h as number) - (c as number)),
  );
  const clip = useTransform(print, (v) => `inset(0 0 ${(1 - v) * 100}% 0)`);
  const receiptY = useTransform(print, [0, 1], [-40, 0]);
  const tagScale = useTransform(p, [W.stop, W.stop + 0.03], [0.6, 1]);
  const tagOpacity = useTransform(p, [W.stop, W.stop + 0.02], [0, 1]);
  const dawn = useTransform(p, [...W.dawn], [0, 1]);

  /* ---- the simulation: spend, clock, log ---- */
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
    const totalRetries = stopped ? MAX_RETRIES : retries + (idleCalls - 0);

    const text = `$${spent.toFixed(2)}`;
    for (const node of numberRefs.current)
      if (node && node.textContent !== text) node.textContent = text;
    if (fillRef.current) fillRef.current.style.width = `${(spent / LIMIT) * 100}%`;

    const dawnK = clamp01((progress - W.dawn[0]) / (W.dawn[1] - W.dawn[0]));
    const night = stopped
      ? OPEN_SECONDS + LOOP_SECONDS + Math.min(t, 40)
      : OPEN_SECONDS + Math.min(t, 30) + k * LOOP_SECONDS;
    const clock = night + dawnK * Math.max(0, WAKE_SECONDS - night);
    if (clockRef.current) clockRef.current.textContent = clockText(clock);
    if (retriesRef.current)
      retriesRef.current.textContent = stopped
        ? `${MAX_RETRIES} retries · next one blocked`
        : retries > 0
          ? `${retries} retries · still going`
          : 'healthy';

    if (s.phase !== nextPhase) {
      s.phase = nextPhase;
      setPhase(nextPhase);
    }
    const shownRetries = stopped ? MAX_RETRIES : retries;
    if (s.retries !== shownRetries || s.idle !== idleCalls || s.phase !== nextPhase) {
      s.retries = shownRetries;
      s.idle = idleCalls;
      setLines(linesFor(nextPhase, shownRetries, idleCalls + 3, OPEN_SECONDS + t));
    }
    void totalRetries;
  });

  /* ---- the impact: sparks and a jolt when the limit holds ---- */
  useMotionValueEvent(p, 'change', (value) => {
    const previous = p.getPrevious() ?? 0;
    if (previous < W.stop && value >= W.stop) {
      const post = postRef.current?.getBoundingClientRect();
      const scene = sceneRef.current?.querySelector('[data-stage]')?.getBoundingClientRect();
      if (post && scene) {
        embersRef.current?.burst(
          post.left - scene.left + post.width / 2,
          post.top - scene.top + post.height / 2,
          120,
        );
      }
      if (!reduce && instrumentRef.current) {
        void animate(
          instrumentRef.current,
          { x: [0, -10, 9, -6, 4, -2, 0] },
          { duration: 0.5, ease: 'easeOut' },
        );
      }
    }
  });

  return (
    <section
      ref={sceneRef}
      data-nav="dark"
      className="relative h-[330vh] bg-iron text-white"
      aria-label="One night with Temir"
    >
      <div data-stage className="grain sticky top-0 h-[100svh] min-h-[640px] overflow-hidden">
        {/* Light: a molten glow from below that breathes with the heat, then dawn. */}
        <motion.div
          aria-hidden
          style={{ opacity: glowOpacity, scale: glowScale }}
          className="pointer-events-none absolute -bottom-[30vh] left-1/2 h-[80vh] w-[140vw] -translate-x-1/2 rounded-[50%] bg-[radial-gradient(closest-side,rgb(255_96_32/0.55),rgb(255_70_20/0.18)_45%,transparent_75%)]"
        />
        <motion.div
          aria-hidden
          style={{ opacity: dawn }}
          className="pointer-events-none absolute inset-0 bg-[radial-gradient(120%_70%_at_50%_0%,rgb(122_146_190/0.28),transparent_60%),linear-gradient(to_bottom,transparent_55%,rgb(255_196_150/0.10))]"
        />
        <div
          aria-hidden
          className="dot-bg pointer-events-none absolute inset-0 opacity-[0.35] [mask-image:radial-gradient(70%_60%_at_50%_40%,black,transparent)] [--ink:#ffffff]"
        />
        <Embers ref={embersRef} heat={heat} />

        {/* Stage A: what Temir is, before the story starts. */}
        <motion.div
          style={{
            opacity: introOpacity,
            y: introY,
            filter: introFilter,
            pointerEvents: introEvents,
          }}
          className="absolute inset-x-0 top-[13vh] z-10 mx-auto max-w-[1240px] px-5 text-center sm:top-[14vh]"
        >
          <motion.div
            initial={reduce ? false : { opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.9, ease: EASE, delay: 0.1 }}
          >
            <Eyebrow tone="dark" className="justify-center">
              Spend limits and signed receipts for AI agents
            </Eyebrow>
          </motion.div>
          <h1 className="display mt-6 text-[52px] text-white sm:text-[76px] lg:text-[92px] xl:text-[104px]">
            <motion.span
              className="block"
              initial={reduce ? false : { opacity: 0, y: 30, filter: 'blur(12px)' }}
              animate={{ opacity: 1, y: 0, filter: 'blur(0px)' }}
              transition={{ duration: 1.1, ease: EASE, delay: 0.2 }}
            >
              Your agents never sleep.
            </motion.span>
            <motion.span
              className="serif block text-[1.08em] tracking-[-0.025em] text-white/60"
              initial={reduce ? false : { opacity: 0, y: 30, filter: 'blur(12px)' }}
              animate={{ opacity: 1, y: 0, filter: 'blur(0px)' }}
              transition={{ duration: 1.1, ease: EASE, delay: 0.45 }}
            >
              Now you can.
            </motion.span>
          </h1>
          <motion.p
            initial={reduce ? false : { opacity: 0, y: 14 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 1, ease: EASE, delay: 0.75 }}
            className="mx-auto mt-7 max-w-[640px] text-[17px] leading-[1.6] text-pretty text-white/62 sm:text-[19px]"
          >
            Temir puts a hard budget on every AI agent, blocks the call that would cross it, and
            signs a receipt for every call that anyone can verify.
          </motion.p>
          <motion.div
            initial={reduce ? false : { opacity: 0, y: 14 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 1, ease: EASE, delay: 0.9 }}
            className="mt-9 flex flex-wrap items-center justify-center gap-3"
          >
            <Cta href="/demo">Open the live demo</Cta>
            <Cta href="/start" tone="glass">
              Start free
            </Cta>
          </motion.div>
        </motion.div>

        {/* Stages B to E: the night, told in captions above the instrument. */}
        <div className="absolute inset-x-0 top-[12vh] z-30 sm:top-[14vh]">
          <Caption
            progress={p}
            range={[0.12, 0.17, 0.36, 0.41]}
            eyebrow="03:12 · a tool starts failing"
            plain="Your agent retries."
            felt="And retries. And retries."
          />
          <Caption
            progress={p}
            range={[0.41, 0.45, 0.53, 0.57]}
            eyebrow="03:14 · $10.00 limit"
            plain="Temir blocks the next call."
            felt="Not next month's invoice. The next call."
          />
          <Caption
            progress={p}
            range={[0.57, 0.61, 0.75, 0.79]}
            eyebrow="Ed25519 · hash-chained"
            plain="Every call gets a receipt."
            felt="Anyone can check it. No one can edit it."
          />
          <Caption
            progress={p}
            range={[0.79, 0.84, 0.99, 1]}
            last
            eyebrow="07:30 · good morning"
            plain={`You wake up to a $${FINAL.toFixed(2)} day.`}
            felt="Not an $850 one."
          >
            <div className="mt-8 flex flex-wrap items-center justify-center gap-3">
              <Cta href="/start">Put a limit on your agents</Cta>
              <Cta href="/demo" tone="glass">
                See the dashboard
              </Cta>
            </div>
          </Caption>
        </div>

        {/* The instrument: one agent's meter, its limit, and its calls. */}
        <motion.div
          style={{ y: instrumentY, scale: instrumentScale, x: instrumentX, opacity: instrumentDim }}
          className="absolute inset-x-0 bottom-[6vh] z-20 mx-auto w-[min(960px,calc(100%-24px))] origin-bottom"
        >
          <div ref={instrumentRef} className="relative">
            <div className="glass-dark edge-light overflow-hidden rounded-[26px]">
              <div className="flex items-center justify-between gap-3 border-b border-white/[0.07] px-4 py-3 sm:px-6">
                <div className="flex min-w-0 items-center gap-2.5 text-[13px]">
                  <span className="size-2 shrink-0 rounded-full bg-[#e76624]" />
                  <span className="truncate font-medium text-white">research-agent</span>
                  <span className="hidden text-white/35 sm:inline">·</span>
                  <span className="hidden text-white/50 sm:inline">daily limit $10.00</span>
                </div>
                <div className="flex shrink-0 items-center gap-3">
                  <span className="hidden items-center gap-1.5 font-mono text-[12px] text-white/50 sm:inline-flex">
                    <Moon className="size-3.5" />
                    <span ref={clockRef} className="num">
                      {clockText(OPEN_SECONDS)}
                    </span>
                  </span>
                  <StatusPill phase={phase} />
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-[minmax(0,1.25fr)_minmax(0,1fr)]">
                <div className="px-5 pt-5 pb-6 sm:px-7 sm:pt-7 sm:pb-8">
                  <div className="eyebrow text-white/45">Spent today</div>
                  <div className="num relative mt-2 text-[64px] leading-none font-semibold tracking-[-0.05em] sm:text-[104px]">
                    <motion.span style={{ opacity: white }} className="block text-white">
                      <span ref={(n) => void (numberRefs.current[0] = n)}>${START.toFixed(2)}</span>
                    </motion.span>
                    <motion.span
                      style={{ opacity: hot }}
                      className="molten-text absolute inset-0 drop-shadow-[0_0_30px_rgb(255_90_31/0.35)]"
                      aria-hidden
                    >
                      <span ref={(n) => void (numberRefs.current[1] = n)}>${START.toFixed(2)}</span>
                    </motion.span>
                    <motion.span
                      style={{ opacity: cold }}
                      className="steel-text absolute inset-0"
                      aria-hidden
                    >
                      <span ref={(n) => void (numberRefs.current[2] = n)}>${START.toFixed(2)}</span>
                    </motion.span>
                  </div>
                  <div className="mt-2 font-mono text-[12px] text-white/45">
                    <span ref={retriesRef}>healthy</span>
                  </div>

                  {/* The rail and the limit post. */}
                  <div className="relative mt-7 sm:mt-9">
                    <div className="relative h-3 rounded-full bg-white/[0.07]">
                      <div
                        ref={fillRef}
                        className={cx(
                          'absolute inset-y-0 left-0 rounded-full transition-[background,box-shadow] duration-500',
                          phase === 'stopped'
                            ? 'bg-[linear-gradient(90deg,#8d939c,#d8dce1)]'
                            : 'molten-fill shadow-[0_0_24px_rgb(255_96_32/0.55)]',
                        )}
                        style={{ width: `${(START / LIMIT) * 100}%` }}
                      />
                    </div>
                    <div
                      ref={postRef}
                      className={cx(
                        'absolute -top-3 right-0 h-9 w-[7px] translate-x-1/2 rounded-[3px] transition-[background,box-shadow] duration-500',
                        phase === 'stopped'
                          ? 'bg-white shadow-[0_0_0_3px_rgb(255_255_255/0.12),0_0_28px_rgb(255_255_255/0.5)]'
                          : 'bg-[linear-gradient(180deg,#d9dce1,#7d838c)]',
                      )}
                    />
                    <motion.div
                      style={{ scale: tagScale, opacity: tagOpacity }}
                      className="absolute -top-12 right-0 origin-bottom-right"
                    >
                      <span className="inline-flex items-center gap-1.5 rounded-full bg-[#2c1414] px-2.5 py-1 font-mono text-[11.5px] font-medium text-[#ff8a8a] ring-1 ring-[#ff7b7b]/25">
                        <Ban className="size-3" /> 402 budget_exceeded
                      </span>
                    </motion.div>
                    <div className="mt-2.5 flex justify-between font-mono text-[11.5px] text-white/40">
                      <span>$0</span>
                      <span className="text-white/70">limit $10.00</span>
                    </div>
                  </div>
                </div>

                <div className="border-t border-white/[0.07] md:border-t-0 md:border-l">
                  <div className="flex items-center justify-between px-5 pt-4 pb-2 sm:px-6">
                    <span className="eyebrow text-white/45">Calls</span>
                    <span className="font-mono text-[11px] text-white/35">
                      anthropic · /v1/messages
                    </span>
                  </div>
                  <ul className="h-[148px] overflow-hidden px-2 pb-3 font-mono text-[12px] sm:h-[208px] sm:px-3">
                    {lines.map((line, i) => (
                      <li
                        key={line.key}
                        className={cx(
                          'flex items-center gap-3 rounded-lg px-2.5 py-[7px] sm:px-3',
                          i === 0 && 'animate-rise bg-white/[0.045]',
                        )}
                        style={{ opacity: 1 - i * 0.13 }}
                      >
                        <span className="num hidden text-white/35 sm:inline">{line.time}</span>
                        <span className="min-w-0 flex-1 truncate text-white/80">{line.label}</span>
                        <span
                          className={cx(
                            'shrink-0 rounded px-1.5 py-px text-[11px]',
                            line.tone === 'ok' && 'bg-[#102418] text-[#66d06a]',
                            line.tone === 'error' && 'bg-[#2b2310] text-[#f5c04a]',
                            line.tone === 'blocked' && 'bg-[#2c1414] text-[#ff8a8a]',
                          )}
                        >
                          {line.status}
                        </span>
                        <span className="num w-[58px] shrink-0 text-right text-white/70">
                          {line.cost}
                        </span>
                      </li>
                    ))}
                  </ul>
                </div>
              </div>
            </div>

            {/* The receipt prints out of the instrument's edge. */}
            <motion.div
              style={{ clipPath: clip, y: receiptY }}
              className="pointer-events-none absolute top-[6%] right-2 z-30 w-[260px] origin-top rotate-[3deg] drop-shadow-[0_30px_40px_rgb(0_0_0/0.6)] sm:-top-[14%] sm:-right-8 sm:w-[292px] lg:-right-28"
            >
              {receipt && (
                <ReceiptPaper
                  receipt={receipt}
                  verify={verify}
                  className="!max-w-none !px-5 !text-[11.5px]"
                />
              )}
            </motion.div>
          </div>
        </motion.div>
      </div>
    </section>
  );
}

/** True on screens wide enough to slide the instrument aside for the receipt. */
function useWide() {
  const [wide, setWide] = useState(
    () => typeof window !== 'undefined' && matchMedia('(min-width: 1024px)').matches,
  );
  useEffect(() => {
    const media = matchMedia('(min-width: 1024px)');
    const listener = () => setWide(media.matches);
    media.addEventListener('change', listener);
    return () => media.removeEventListener('change', listener);
  }, []);
  return wide;
}

function StatusPill({ phase }: { phase: Phase }) {
  return (
    <span
      className={cx(
        'inline-flex h-7 items-center gap-2 rounded-full px-3 text-[12px] font-medium transition-colors duration-500',
        phase === 'running' && 'bg-white/[0.07] text-white/75',
        phase === 'looping' && 'bg-[#3a160c] text-[#ff9a6a]',
        phase === 'stopped' && 'bg-white text-[#121211]',
      )}
    >
      <span
        className={cx(
          'size-1.5 rounded-full',
          phase === 'running' && 'bg-[#53c556]',
          phase === 'looping' && 'animate-ping bg-[#ff6a2c]',
          phase === 'stopped' && 'bg-[#121211]',
        )}
      />
      {phase === 'running' ? 'Running' : phase === 'looping' ? 'Looping' : 'Stopped by Temir'}
    </span>
  );
}
