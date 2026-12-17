import { useEffect, useState } from 'react';

import { Divider, Inscription, Tamga } from '../../components/brand';
import { Carved } from '../../components/carved';
import { Reveal } from '../../components/motion';
import { cx } from '../../components/ui';
import { MODEL_SALES } from '../../lib/features';
import { Cta, Eyebrow } from './kit';

function useNarrow() {
  const query = '(max-width: 639px)';
  const [narrow, setNarrow] = useState(
    () => typeof window !== 'undefined' && matchMedia(query).matches,
  );
  useEffect(() => {
    const media = matchMedia(query);
    const listener = () => setNarrow(media.matches);
    media.addEventListener('change', listener);
    return () => media.removeEventListener('change', listener);
  }, []);
  return narrow;
}

/**
 * The opening: three words cut into the stone, stroke by stroke, closed by the one mark in
 * colour. Everything the product does is in the sentence; the lozenge is where it stops.
 */
export function Hero() {
  const narrow = useNarrow();
  return (
    <section className="grain relative bg-page pt-[60px]" aria-label="Temir">
      <div className="relative z-10 mx-auto max-w-[1280px] px-5 sm:px-8">
        <div className="flex items-center justify-between gap-6 pt-7 sm:pt-10">
          <Eyebrow>Spend limits and signed receipts for AI agents</Eyebrow>
          <span className="eyebrow hidden items-center gap-3 text-ink-3 md:flex">
            <Inscription className="text-[17px] tracking-normal text-ink" />
            <Divider className="text-[12px]" />
            Temir
            <Divider className="text-[12px]" />
            Old Turkic for iron
          </span>
        </div>
        <h1 className="sr-only">Spend stops here.</h1>
        <div className="relative mt-7 sm:mt-9">
          <Carved
            key={narrow ? 'narrow' : 'wide'}
            lines={narrow ? ['Spend', 'stops', 'here'] : ['Spend stops', 'here']}
            stop
            delay={0.2}
            className="text-ink"
          />
          <div className="mt-6 pb-2 xl:absolute xl:right-0 xl:bottom-[6.2%] xl:mt-0 xl:w-[46.5%] xl:pb-0">
            <Reveal delay={0.9}>
              <p className="max-w-[560px] text-[17px] leading-[1.6] text-pretty text-ink-2 sm:text-[19px] xl:text-[17.5px] xl:leading-[1.55]">
                Temir puts a hard budget on every AI agent, blocks the call that would cross it, and
                signs a receipt for every call that anyone can verify.
              </p>
            </Reveal>
            <Reveal delay={1.05}>
              <div className="mt-6 flex flex-wrap items-center gap-3 xl:mt-5">
                <Cta href="/demo">Open the live demo</Cta>
                <Cta href="/start" tone="line">
                  Start free
                </Cta>
              </div>
            </Reveal>
          </div>
        </div>
      </div>
      <Frieze />
    </section>
  );
}

/* --------------------------------------------------------------------- frieze */

const AGENTS = ['support-bot', 'research-agent', 'billing-ops', 'nightly-etl', 'sales-copilot'];
const ACTIONS = [
  ['gpt-5-mini', 'openai'],
  ['claude-sonnet-5-5', 'anthropic'],
  ['create_refund', 'stripe'],
  ['search_web', 'brave'],
  ['create_issue', 'github'],
  ['gemini-4-neon', MODEL_SALES ? 'temir' : 'openrouter'],
  ['delete_repo', 'github'],
  ['flux-2-pro', MODEL_SALES ? 'temir' : 'fal'],
] as const;

/** A deterministic stream of receipts (illustrative traffic, the same on every load). */
function entries(seed: number, n: number) {
  let s = seed;
  const rnd = () => ((s = (s * 16807) % 2147483647) - 1) / 2147483646;
  return Array.from({ length: n }, (_, i) => {
    const agent = AGENTS[Math.floor(rnd() * AGENTS.length)]!;
    const [action, route] = ACTIONS[Math.floor(rnd() * ACTIONS.length)]!;
    const denied = action === 'delete_repo' || rnd() < 0.08;
    const cost = (rnd() * 0.04 + 0.0004).toFixed(4);
    const id = Math.floor(rnd() * 0xffffffff)
      .toString(36)
      .padStart(7, '0');
    return { key: `${seed}-${i}`, agent, action, route, denied, cost, id };
  });
}

/**
 * The frieze under the headline: receipts passing, each sealed with the tamga of its own id.
 * A blocked call is the only thing in it that carries colour.
 */
function Frieze() {
  const row = entries(7, 16);
  return (
    <div className="relative z-10 mt-12 border-y-[1.5px] border-ink sm:mt-16" aria-label="Receipts">
      <div className="mx-auto flex max-w-[1280px] items-stretch">
        <div className="eyebrow hidden shrink-0 items-center border-r-[1.5px] border-ink px-8 text-ink lg:flex">
          Every call, signed
        </div>
        <div className="marquee-host min-w-0 flex-1 overflow-hidden">
          <div className="marquee" style={{ ['--marquee-duration' as string]: '95s' }}>
            {[...row, ...row].map((c, i) => (
              <span
                key={`${c.key}-${i}`}
                className="flex h-[52px] shrink-0 items-center gap-3 border-r border-line-strong px-5 font-mono text-[12px] text-ink-2"
              >
                <Tamga
                  of={c.id + c.agent}
                  className={cx('size-[22px]', c.denied ? 'text-accent' : 'text-ink')}
                  strokeWidth={9.5}
                />
                <span className="text-ink">{c.agent}</span>
                <span className="text-ink-3">{c.action}</span>
                <span className="text-ink-3/70">{c.route}</span>
                {c.denied ? (
                  <span className="bengu bg-accent px-1.5 py-0.5 text-[10.5px] tracking-[0.12em] text-white">
                    BLOCKED
                  </span>
                ) : (
                  <span className="num text-ink">${c.cost}</span>
                )}
              </span>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
