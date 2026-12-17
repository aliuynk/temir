import { ArrowRight } from 'lucide-react';
import type { ReactNode } from 'react';

import { Divider, Lozenge } from '../../components/brand';
import { Cut, Reveal } from '../../components/motion';
import { cx } from '../../components/ui';
import { Link } from '../../lib/router';

type CtaTone =
  'heat' | 'iron' | 'stone' | 'line' | 'line-light' | 'heat-on-stone' | 'line-on-stone';

const ctaTones: Record<CtaTone, string> = {
  heat: 'bg-accent text-white hover:bg-ink hover:text-page',
  iron: 'bg-ink text-page hover:bg-accent hover:text-white',
  stone: 'bg-[#ece7dd] text-iron hover:bg-heat-bright',
  line: 'text-ink ring-[1.5px] ring-ink ring-inset hover:bg-ink hover:text-page',
  'heat-on-stone': 'bg-heat text-white hover:bg-[#14161a] hover:text-[#ece7dd]',
  'line-on-stone':
    'text-[#14161a] ring-[1.5px] ring-[#14161a] ring-inset hover:bg-[#14161a] hover:text-[#ece7dd]',
  'line-light':
    'text-[#ece7dd] ring-[1.5px] ring-[#ece7dd]/60 ring-inset hover:bg-[#ece7dd] hover:text-iron',
};

/**
 * The landing page's call to action: a slab lettered in Bengü. On hover the arrow travels
 * and the slab changes material (iron to heat, heat to iron), nothing glows or lifts.
 */
export function Cta({
  children,
  href,
  onClick,
  tone = 'heat',
  size = 'lg',
  external,
  className,
}: {
  children: ReactNode;
  href?: string;
  onClick?: () => void;
  tone?: CtaTone;
  size?: 'md' | 'lg';
  external?: boolean;
  className?: string;
}) {
  const body = (
    <>
      <span>{children}</span>
      <ArrowRight
        className={cx(
          'shrink-0 transition-transform duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] group-hover:translate-x-1.5',
          size === 'lg' ? 'size-[18px]' : 'size-4',
        )}
        strokeWidth={2.3}
        strokeLinecap="square"
        strokeLinejoin="miter"
      />
    </>
  );
  const cls = cx(
    'bengu group inline-flex items-center justify-between whitespace-nowrap uppercase transition-colors duration-150',
    size === 'lg'
      ? 'h-[54px] gap-6 px-6 text-[14px] tracking-[0.13em]'
      : 'h-11 gap-4 px-4.5 text-[12.5px] tracking-[0.13em]',
    ctaTones[tone],
    className,
  );
  if (href && (external || /^https?:/.test(href)))
    return (
      <a href={href} target="_blank" rel="noreferrer" className={cls}>
        {body}
      </a>
    );
  if (href)
    return (
      <Link href={href} className={cls} onClick={onClick}>
        {body}
      </Link>
    );
  return (
    <button type="button" onClick={onClick} className={cls}>
      {body}
    </button>
  );
}

/** A small engraved label, opened by the lozenge. */
export function Eyebrow({
  children,
  tone = 'auto',
  className,
}: {
  children: ReactNode;
  tone?: 'auto' | 'dark';
  className?: string;
}) {
  return (
    <div
      className={cx(
        'eyebrow inline-flex items-center gap-2.5',
        tone === 'dark' ? 'text-[#ece7dd]/60' : 'text-ink-2',
        className,
      )}
    >
      <Lozenge className="!h-[7px] !w-[7px] text-accent" />
      {children}
    </div>
  );
}

/**
 * How every section opens: its number and name on a rule, like the head of a ledger page.
 */
export function SectionHead({
  no,
  name,
  note,
  tone = 'auto',
}: {
  no: string;
  name: string;
  note?: ReactNode;
  tone?: 'auto' | 'dark';
}) {
  const dark = tone === 'dark';
  return (
    <div
      className={cx(
        'eyebrow flex items-center justify-between gap-6 border-t-[1.5px] pt-4',
        dark ? 'border-[#ece7dd]/25 text-[#ece7dd]/60' : 'border-ink text-ink-2',
      )}
    >
      <span className="flex items-center gap-3">
        <span className={cx('num', dark ? 'text-[#ece7dd]' : 'text-ink')}>{no}</span>
        <Divider className="text-[12px] text-accent" />
        <span>{name}</span>
      </span>
      {note && <span className="hidden text-right opacity-80 sm:block">{note}</span>}
    </div>
  );
}

/**
 * A section heading in two cuts: the statement at full weight, then the turn of the thought
 * cut lighter. Each line is revealed the way a chisel travels.
 */
export function Heading({
  plain,
  felt,
  children,
  tone = 'auto',
  size = 'lg',
  className,
}: {
  plain: string;
  felt?: string;
  children?: ReactNode;
  tone?: 'auto' | 'dark';
  size?: 'md' | 'lg';
  className?: string;
}) {
  const dark = tone === 'dark';
  return (
    <div className={cx('max-w-[1040px]', className)}>
      <h2
        className={cx(
          'display text-balance',
          size === 'lg'
            ? 'text-[34px] sm:text-[52px] lg:text-[68px]'
            : 'text-[30px] sm:text-[40px] lg:text-[48px]',
          dark ? 'text-[#ece7dd]' : 'text-ink',
        )}
      >
        <Cut>{plain}</Cut>
        {felt && (
          <Cut delay={0.22} className={cx('font-light', dark ? 'text-[#ece7dd]/55' : 'text-ink-3')}>
            {felt}
          </Cut>
        )}
      </h2>
      {children && (
        <Reveal delay={0.25}>
          <p
            className={cx(
              'mt-7 max-w-[620px] text-[17px] leading-[1.65] text-pretty sm:text-[18.5px]',
              dark ? 'text-[#ece7dd]/65' : 'text-ink-2',
            )}
          >
            {children}
          </p>
        </Reveal>
      )}
    </div>
  );
}

/** The frame every landing section sits in. */
export function Section({
  id,
  tone = 'auto',
  className,
  children,
  label,
}: {
  id?: string;
  tone?: 'auto' | 'dark' | 'chalk';
  className?: string;
  children: ReactNode;
  label?: string;
}) {
  return (
    <section
      id={id}
      aria-label={label}
      data-nav={tone === 'dark' ? 'dark' : undefined}
      className={cx(
        'relative scroll-mt-16',
        tone === 'dark' && 'bg-iron text-[#ece7dd]',
        tone === 'chalk' && 'bg-surface',
        tone === 'auto' && 'bg-page',
        className,
      )}
    >
      <div className="mx-auto max-w-[1280px] px-5 pt-6 pb-24 sm:px-8 sm:pb-32">{children}</div>
    </section>
  );
}
