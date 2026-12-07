import { ArrowRight, Ban, Check, Cloud, Database, Link2, X } from 'lucide-react';
import { motion, useInView, useReducedMotion } from 'motion/react';
import { useEffect, useRef, useState, type ReactNode } from 'react';

import { EASE, Reveal } from '../../components/motion';
import { cx } from '../../components/ui';
import { Heading } from './kit';

function Tile({
  title,
  text,
  children,
  className,
  delay = 0,
}: {
  title: string;
  text: string;
  children: ReactNode;
  className?: string;
  delay?: number;
}) {
  return (
    <Reveal delay={delay} className={cx('h-full', className)}>
      <div className="group flex h-full flex-col overflow-hidden rounded-[28px] border border-line bg-surface transition-[box-shadow,transform] duration-500 ease-[cubic-bezier(0.22,1,0.36,1)] hover:-translate-y-1 hover:shadow-[0_30px_60px_-30px_rgb(18_18_17/0.25)]">
        <div className="relative flex min-h-[220px] flex-1 items-center justify-center overflow-hidden bg-[linear-gradient(180deg,var(--surface-2),var(--surface))] px-6 pt-8 pb-4">
          {children}
        </div>
        <div className="px-7 pt-2 pb-7">
          <h3 className="text-[19px] font-semibold tracking-[-0.025em]">{title}</h3>
          <p className="mt-2 text-[15px] leading-[1.6] text-ink-2">{text}</p>
        </div>
      </div>
    </Reveal>
  );
}

/** Loops a counter 0..n-1 every `ms` while visible. */
function useTicker(n: number, ms: number) {
  const ref = useRef<HTMLDivElement>(null);
  const inView = useInView(ref, { margin: '-10% 0px' });
  const reduce = useReducedMotion();
  const [i, setI] = useState(0);
  useEffect(() => {
    if (!inView || reduce) return;
    const id = setInterval(() => setI((v) => (v + 1) % n), ms);
    return () => clearInterval(id);
  }, [inView, n, ms, reduce]);
  return [ref, i] as const;
}

function BudgetsVisual() {
  const [ref, tick] = useTicker(2, 3200);
  const rows = [
    { name: 'support-bot', color: 'var(--s1)', from: 0.18, to: 0.46, limit: '$5.00' },
    { name: 'research-agent', color: 'var(--s2)', from: 0.55, to: 1, limit: '$10.00' },
    { name: 'billing-ops', color: 'var(--s3)', from: 0.08, to: 0.22, limit: '$20.00' },
  ];
  return (
    <div ref={ref} className="w-full max-w-[520px] space-y-5">
      {rows.map((row, i) => {
        const value = tick ? row.to : row.from;
        const hit = value >= 1;
        return (
          <div key={row.name}>
            <div className="mb-2 flex items-center justify-between text-[13px]">
              <span className="inline-flex items-center gap-2 font-medium">
                <span className="size-2 rounded-full" style={{ background: row.color }} />
                {row.name}
              </span>
              <span className="num text-ink-3">
                {hit ? (
                  <motion.span
                    initial={{ opacity: 0, y: 4 }}
                    animate={{ opacity: 1, y: 0 }}
                    className="inline-flex items-center gap-1 rounded-full bg-bad-wash px-2 py-0.5 font-mono text-[11px] text-bad-ink"
                  >
                    <Ban className="size-3" /> 402 at {row.limit}
                  </motion.span>
                ) : (
                  `limit ${row.limit}`
                )}
              </span>
            </div>
            <div className="relative h-2.5 rounded-full bg-ink/[0.06]">
              <motion.div
                className={cx('absolute inset-y-0 left-0 rounded-full', hit && 'molten-fill')}
                style={hit ? undefined : { background: 'var(--ink)' }}
                animate={{ width: `${value * 100}%` }}
                transition={{ duration: 1.6, ease: EASE, delay: i * 0.12 }}
              />
              <span className="absolute -top-1 right-0 h-[18px] w-[3px] rounded-full bg-ink/70" />
            </div>
          </div>
        );
      })}
    </div>
  );
}

function AllowlistVisual() {
  const [ref, tick] = useTicker(2, 2600);
  const tools = ['search_web', 'create_issue', 'delete_repo', 'list_pulls'];
  return (
    <div
      ref={ref}
      className="w-full max-w-[280px] rounded-2xl bg-iron-2 p-4 font-mono text-[12px] leading-[1.8] text-white/70 shadow-[0_20px_40px_-20px_rgb(0_0_0/0.5)]"
    >
      <div className="text-white/40">tools/list →</div>
      {tools.map((tool) => {
        const blocked = tool === 'delete_repo';
        return (
          <motion.div
            key={tool}
            animate={
              blocked && tick
                ? { opacity: 0.35, x: 6, height: 'auto' }
                : { opacity: 1, x: 0, height: 'auto' }
            }
            transition={{ duration: 0.6, ease: EASE }}
            className={cx(
              'flex items-center gap-2 pl-3',
              blocked && tick > 0 && 'text-[#ff8a8a] line-through',
            )}
          >
            {blocked && tick ? (
              <X className="size-3 shrink-0" />
            ) : (
              <Check className="size-3 shrink-0 text-[#66d06a]" />
            )}
            {tool}
          </motion.div>
        );
      })}
    </div>
  );
}

function ChainVisual() {
  const [ref, tick] = useTicker(4, 900);
  const hashes = ['9f2c…a1', '4b7e…0d', 'c81a…5f', 'e03d…92'];
  return (
    <div ref={ref} className="flex items-center">
      {hashes.map((hash, i) => (
        <div key={hash} className="flex items-center">
          <motion.div
            animate={{
              y: tick === i ? -6 : 0,
              boxShadow:
                tick === i
                  ? '0 16px 30px -12px rgb(255 90 31 / 0.45)'
                  : '0 4px 12px -6px rgb(0 0 0 / 0.15)',
            }}
            transition={{ type: 'spring', stiffness: 300, damping: 20 }}
            className="receipt-paper w-[64px] !py-3 px-2 text-center font-mono text-[9px] leading-tight [--tooth:4px] sm:w-[72px]"
          >
            <div className="font-bold tracking-[0.1em]">#{41_210 + i}</div>
            <div className="mt-1 opacity-60">{hash}</div>
          </motion.div>
          {i < hashes.length - 1 && (
            <Link2
              className={cx(
                'mx-1 size-3.5 transition-colors duration-300',
                tick === i ? 'text-accent' : 'text-ink-3',
              )}
            />
          )}
        </div>
      ))}
    </div>
  );
}

function FailoverVisual() {
  const [ref, tick] = useTicker(3, 1300);
  return (
    <div ref={ref} className="flex w-full max-w-[300px] flex-col gap-3 font-mono text-[12px]">
      <div className="flex items-center justify-between rounded-2xl bg-surface px-4 py-3 ring-1 ring-line">
        <span>openai</span>
        <motion.span
          animate={{ opacity: tick >= 1 ? 1 : 0.25 }}
          className="inline-flex items-center gap-1 rounded-full bg-warn-wash px-2 py-0.5 text-warn-ink"
        >
          <X className="size-3" /> 503
        </motion.span>
      </div>
      <div className="flex justify-center">
        <motion.span
          animate={{ y: tick >= 1 ? [0, 6, 0] : 0, opacity: tick >= 1 ? 1 : 0.3 }}
          transition={{ duration: 0.6 }}
        >
          <ArrowRight className="size-4 rotate-90 text-accent" />
        </motion.span>
      </div>
      <div className="flex items-center justify-between rounded-2xl bg-surface px-4 py-3 ring-1 ring-line">
        <span>openrouter</span>
        <motion.span
          animate={{ opacity: tick >= 2 ? 1 : 0.25, scale: tick >= 2 ? 1 : 0.9 }}
          className="inline-flex items-center gap-1 rounded-full bg-good-wash px-2 py-0.5 text-good-ink"
        >
          <Check className="size-3" /> 200
        </motion.span>
      </div>
    </div>
  );
}

function DashboardVisual() {
  const ref = useRef<HTMLDivElement>(null);
  const inView = useInView(ref, { once: true, margin: '-10% 0px' });
  const points = [12, 18, 14, 22, 19, 30, 26, 38, 33, 44, 40, 52];
  const w = 260;
  const h = 90;
  const path = points
    .map((v, i) => `${i ? 'L' : 'M'}${(i / (points.length - 1)) * w},${h - (v / 56) * h}`)
    .join(' ');
  return (
    <div ref={ref} className="w-full max-w-[280px]">
      <div className="text-[12px] text-ink-3">Spend today</div>
      <div className="num mt-1 text-[34px] font-semibold tracking-[-0.045em]">$2.02</div>
      <svg viewBox={`0 0 ${w} ${h + 6}`} className="mt-3 w-full overflow-visible">
        <motion.path
          d={path}
          fill="none"
          stroke="var(--ink)"
          strokeWidth={2.2}
          strokeLinecap="round"
          strokeLinejoin="round"
          initial={{ pathLength: 0 }}
          animate={inView ? { pathLength: 1 } : undefined}
          transition={{ duration: 1.8, ease: EASE }}
        />
        <motion.circle
          cx={w}
          cy={h - (52 / 56) * h}
          r={5}
          fill="var(--accent)"
          stroke="var(--surface)"
          strokeWidth={2.5}
          initial={{ scale: 0 }}
          animate={inView ? { scale: 1 } : undefined}
          transition={{ delay: 1.6, type: 'spring', stiffness: 400, damping: 15 }}
        />
      </svg>
    </div>
  );
}

export function Features() {
  return (
    <section className="bg-page">
      <div className="mx-auto max-w-[1180px] px-5 py-28 sm:px-8 sm:py-36">
        <Heading
          eyebrow="What you get"
          plain="A spending policy your agents"
          felt="can’t talk their way around."
        />
        <div className="mt-16 grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
          <Tile
            className="md:col-span-2"
            title="Hard budgets"
            text="Daily and monthly limits per agent, plus a cap per call. Checked before the request leaves, not on next month’s invoice."
          >
            <BudgetsVisual />
          </Tile>
          <Tile
            delay={0.08}
            title="Tool allowlists for MCP"
            text="Blocked tools disappear from tools/list, so the model never sees them. If it tries anyway, it gets a readable error."
          >
            <AllowlistVisual />
          </Tile>
          <Tile
            title="Signed, chained receipts"
            text="Ed25519 over canonical JSON, each one holding the hash of the last. Edited, dropped or reordered receipts fail verification."
          >
            <ChainVisual />
          </Tile>
          <Tile
            delay={0.08}
            title="Failover"
            text="A 429 or 5xx from one provider retries on the next one you chose, with model names mapped. Still one call, one receipt."
          >
            <FailoverVisual />
          </Tile>
          <Tile
            delay={0.16}
            title="A live dashboard"
            text="Spend by agent by hour, budgets about to run out, every receipt as it is signed, and a switch to pause any agent."
          >
            <DashboardVisual />
          </Tile>
        </div>
        <Reveal>
          <div className="mt-4 flex flex-col items-start justify-between gap-6 rounded-[28px] border border-line bg-surface px-7 py-7 sm:flex-row sm:items-center sm:px-9">
            <div className="flex items-center gap-4">
              <span className="grid size-12 place-items-center rounded-2xl bg-accent-wash text-accent-ink">
                <Cloud className="size-5" />
              </span>
              <div>
                <h3 className="text-[19px] font-semibold tracking-[-0.025em]">
                  Runs on your own Cloudflare account
                </h3>
                <p className="mt-1 text-[15px] text-ink-2">
                  One Worker and one Durable Object per workspace. The free plan is enough to start.
                </p>
              </div>
            </div>
            <div className="flex items-center gap-2 font-mono text-[12px] text-ink-3">
              <span className="inline-flex items-center gap-1.5 rounded-full bg-surface-2 px-3 py-1.5 ring-1 ring-line">
                <Cloud className="size-3.5" /> 1 Worker
              </span>
              <span className="inline-flex items-center gap-1.5 rounded-full bg-surface-2 px-3 py-1.5 ring-1 ring-line">
                <Database className="size-3.5" /> SQLite per workspace
              </span>
            </div>
          </div>
        </Reveal>
      </div>
    </section>
  );
}
