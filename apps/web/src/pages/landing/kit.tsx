import { ArrowRight } from 'lucide-react';
import type { ReactNode } from 'react';

import { cx } from '../../components/ui';
import { Link } from '../../lib/router';
import { Reveal, Words } from '../../components/motion';

type CtaTone = 'molten' | 'light' | 'glass' | 'ink' | 'outline';

const ctaTones: Record<CtaTone, { pill: string; dot: string }> = {
  molten: {
    pill: 'bg-accent text-white shadow-[inset_0_1px_0_rgb(255_255_255/0.28),0_14px_40px_-12px_rgb(255_90_31/0.75)] hover:shadow-[inset_0_1px_0_rgb(255_255_255/0.28),0_18px_48px_-10px_rgb(255_90_31/0.9)]',
    dot: 'bg-white text-accent',
  },
  light: {
    pill: 'bg-white text-[#121211] shadow-[0_10px_30px_-12px_rgb(0_0_0/0.5)]',
    dot: 'bg-[#121211] text-white',
  },
  glass: {
    pill: 'bg-white/[0.07] text-white ring-1 ring-white/15 ring-inset backdrop-blur-md hover:bg-white/[0.12]',
    dot: 'bg-white/15 text-white',
  },
  ink: {
    pill: 'bg-ink text-page shadow-[inset_0_1px_0_rgb(255_255_255/0.14),0_10px_30px_-14px_rgb(0_0_0/0.55)]',
    dot: 'bg-page text-ink',
  },
  outline: {
    pill: 'bg-surface text-ink ring-1 ring-line-strong ring-inset hover:bg-surface-2',
    dot: 'bg-ink text-page',
  },
};

/**
 * The landing page's call to action: a pill whose arrow sits in its own circle and slides
 * through on hover, so the button feels like it is already moving where it leads.
 */
export function Cta({
  children,
  href,
  onClick,
  tone = 'molten',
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
  const t = ctaTones[tone];
  const body = (
    <>
      <span className="pl-1">{children}</span>
      <span
        className={cx(
          'relative grid shrink-0 place-items-center overflow-hidden rounded-full transition-transform duration-500 ease-[cubic-bezier(0.22,1,0.36,1)] group-hover:translate-x-0.5',
          size === 'lg' ? 'size-9' : 'size-7',
          t.dot,
        )}
      >
        <ArrowRight
          className={cx(
            'transition-transform duration-500 ease-[cubic-bezier(0.22,1,0.36,1)] group-hover:translate-x-[180%]',
            size === 'lg' ? 'size-4' : 'size-3.5',
          )}
        />
        <ArrowRight
          className={cx(
            'absolute -translate-x-[180%] transition-transform duration-500 ease-[cubic-bezier(0.22,1,0.36,1)] group-hover:translate-x-0',
            size === 'lg' ? 'size-4' : 'size-3.5',
          )}
        />
      </span>
    </>
  );
  const cls = cx(
    'group inline-flex items-center justify-between gap-3 rounded-full font-medium whitespace-nowrap transition-[background,box-shadow,transform] duration-300 active:scale-[0.97]',
    size === 'lg' ? 'h-[52px] pr-2 pl-5 text-[15.5px]' : 'h-10 pr-1.5 pl-4 text-[14px]',
    t.pill,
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
        'eyebrow inline-flex items-center gap-2',
        tone === 'dark' ? 'text-white/55' : 'text-ink-3',
        className,
      )}
    >
      <span className="size-1.5 rounded-full bg-accent" />
      {children}
    </div>
  );
}

/**
 * A section heading in two voices: the plain statement in sans, then the feeling in
 * serif italic. Words arrive one by one as it scrolls into view.
 */
export function Heading({
  eyebrow,
  plain,
  felt,
  children,
  tone = 'auto',
  align = 'left',
  className,
}: {
  eyebrow?: string;
  plain: string;
  felt?: string;
  children?: ReactNode;
  tone?: 'auto' | 'dark';
  align?: 'left' | 'center';
  className?: string;
}) {
  return (
    <div
      className={cx(
        align === 'center' ? 'mx-auto max-w-[880px] text-center' : 'max-w-[900px]',
        className,
      )}
    >
      {eyebrow && (
        <Reveal>
          <Eyebrow tone={tone}>{eyebrow}</Eyebrow>
        </Reveal>
      )}
      <h2
        className={cx(
          'display mt-5 text-[40px] text-balance sm:text-[56px] lg:text-[64px]',
          tone === 'dark' ? 'text-white' : 'text-ink',
        )}
      >
        <Words text={plain} />
        {felt && (
          <>
            <br />
            <Words
              text={felt}
              delay={0.12 + plain.split(' ').length * 0.045}
              className={cx(
                'serif text-[1.06em] tracking-[-0.02em]',
                tone === 'dark' ? 'text-white/60' : 'text-ink-3',
              )}
            />
          </>
        )}
      </h2>
      {children && (
        <Reveal delay={0.25}>
          <p
            className={cx(
              'mt-6 max-w-[680px] text-[17px] leading-[1.65] text-pretty sm:text-[18.5px]',
              align === 'center' && 'mx-auto max-w-[640px]',
              tone === 'dark' ? 'text-white/62' : 'text-ink-2',
            )}
          >
            {children}
          </p>
        </Reveal>
      )}
    </div>
  );
}
