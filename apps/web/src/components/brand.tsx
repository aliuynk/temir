import { useMemo, type CSSProperties } from 'react';

import { cx } from './ui';

/**
 * The lozenge is the identity's full stop: the mark a chisel corner leaves, and the dot of
 * every Temir Bengü letter. In heat it means "this is where it stops".
 */
export function Lozenge({ className, style }: { className?: string; style?: CSSProperties }) {
  return <span aria-hidden className={cx('lozenge', className)} style={style} />;
}

/**
 * The word divider of the Orkhon inscriptions: two lozenges, one above the other. Temir
 * stands where it stands: between two words, the agent and what it calls.
 */
export function Divider({ className }: { className?: string }) {
  return (
    <span
      aria-hidden
      className={cx('inline-flex flex-col justify-center gap-[0.42em] align-middle', className)}
    >
      <span className="lozenge !h-[0.3em] !w-[0.3em]" />
      <span className="lozenge !h-[0.3em] !w-[0.3em]" />
    </span>
  );
}

/** The wordmark: TEMIR in Bengü, closed with the heat lozenge. */
export function Logo({
  className,
  tone = 'auto',
}: {
  className?: string;
  tone?: 'auto' | 'light';
}) {
  return (
    <span
      className={cx(
        'bengu inline-flex items-baseline text-[22px] leading-none font-bold tracking-[0.07em] uppercase',
        tone === 'light' ? 'text-[#ece7dd]' : 'text-ink',
        className,
      )}
    >
      Temir
      <span
        aria-hidden
        className="lozenge ml-[0.14em] !h-[0.27em] !w-[0.27em] translate-y-[-0.03em] text-accent"
      />
    </span>
  );
}

/** The mark for small squares (favicon, app icon, avatars): the Bengü T and its full stop. */
export function Mark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 32 32" className={cx('size-7', className)} aria-hidden>
      <rect width="32" height="32" fill="#14161a" />
      <path d="M6 7.5h16v3.4h-6.3V25h-3.4V10.9H6z" fill="#ece7dd" />
      <path d="M23.6 18.4l3.3 3.3-3.3 3.3-3.3-3.3z" fill="#ff5a2b" />
    </svg>
  );
}

/* ----------------------------------------------------------------------- tamga */

/** FNV-1a, stretched into as many bytes as asked. Not a secret, only a fingerprint. */
function bytesOf(input: string, n: number): number[] {
  const hex = input.replace(/^sha256:/, '');
  if (/^[0-9a-f]{16,}$/i.test(hex)) {
    const out: number[] = [];
    for (let i = 0; i < n; i++)
      out.push(
        parseInt(hex.slice((i * 2) % (hex.length - 1), ((i * 2) % (hex.length - 1)) + 2), 16),
      );
    return out;
  }
  let h = 0x811c9dc5;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  const out: number[] = [];
  for (let i = 0; i < n; i++) {
    h ^= h << 13;
    h ^= h >>> 17;
    h ^= h << 5;
    out.push((h >>> 0) & 0xff);
  }
  return out;
}

const L = 24;
const C = 50;
const R = 76;
const HEAD: (string | null)[] = [
  null,
  `M${L} 33L${C} 14L${R} 33`, // roof
  `M${L} 16H${R}`, // lintel
  `M${L} 14L${C} 33L${R} 14`, // fork
  `M${L} 30L37 15L${C} 30L63 15L${R} 30`, // double roof, as on the Orkhon R
  `M${C} 4L60 14L${C} 24L40 14Z`, // lozenge
];
const FOOT: (string | null)[] = [
  null,
  `M${L} 67L${C} 86L${R} 67`,
  `M${L} 84H${R}`,
  `M${L} 86L${C} 67L${R} 86`,
  `M${C} 76L60 86L${C} 96L40 86Z`,
  null,
];
const ARM = (side: 1 | -1): (string | null)[] => {
  const x = side === 1 ? R : L;
  const bow = C + side * 30;
  return [
    null,
    `M${C} 52L${x} 34`, // branch up
    `M${C} 48L${x} 66`, // branch down
    `M${C} 50H${x}`, // bar
    `M${C} 33Q${bow} 50 ${C} 67`, // bow
    `M${C} 40L${x} 50L${C} 60`, // chevron
    null,
  ];
};

/**
 * A tamga: the kind of mark Turkic clans branded onto what was theirs. Here it is a
 * fingerprint you can see. The same id or hash always draws the same mark, and a changed
 * hash draws a different one, in the strokes the typeface is made of.
 */
export function Tamga({
  of,
  className,
  strokeWidth = 8.5,
  title,
  style,
}: {
  of: string;
  className?: string;
  strokeWidth?: number;
  title?: string;
  style?: CSSProperties;
}) {
  const paths = useMemo(() => {
    const b = bytesOf(of, 8);
    const head = HEAD[b[0]! % HEAD.length]!;
    const foot = FOOT[b[1]! % FOOT.length]!;
    const left = ARM(-1)[b[2]! % 7]!;
    const right = ARM(1)[b[3]! % 7]!;
    const spineKind = b[4]! % 5;
    const closed = (p: string | null) => !!p && p.endsWith('Z');
    const top = closed(head) ? 24 : head ? 14 : 12;
    const bottom = closed(foot) ? 76 : foot ? 86 : 88;
    let spine: string | null = `M${C} ${top}V${bottom}`;
    if (spineKind === 3 && (left || right)) spine = `M${C} ${top}V56`;
    if (spineKind === 4 && (left || right)) spine = `M${C} 44V${bottom}`;
    const out = [spine, head, foot, left, right].filter(Boolean) as string[];
    const dot = b[5]! % 4;
    const dots: string[] = [];
    const lz = (x: number, y: number) =>
      `M${x} ${y - 6}L${x + 6} ${y}L${x} ${y + 6}L${x - 6} ${y}Z`;
    if (dot === 1 && !left) dots.push(lz(L + 2, 50));
    if (dot === 2 && !right) dots.push(lz(R - 2, 50));
    if (dot === 3 && !left && !right) dots.push(lz(L + 2, 50), lz(R - 2, 50));
    return { strokes: out, dots };
  }, [of]);
  return (
    <svg
      viewBox="0 0 100 100"
      className={cx('size-6 shrink-0', className)}
      style={style}
      role={title ? 'img' : undefined}
      aria-hidden={title ? undefined : true}
      aria-label={title}
    >
      <g
        fill="none"
        stroke="currentColor"
        strokeWidth={strokeWidth}
        strokeLinecap="butt"
        strokeLinejoin="miter"
        strokeMiterlimit={8}
      >
        {paths.strokes.map((d, i) => (
          <path key={i} d={d} />
        ))}
      </g>
      {paths.dots.map((d, i) => (
        <path key={i} d={d} fill="currentColor" />
      ))}
    </svg>
  );
}

/** A tamga set in a square die, the way a seal is struck beside a document. */
export function Seal({
  of,
  className,
  tone = 'ink',
}: {
  of: string;
  className?: string;
  tone?: 'ink' | 'heat' | 'stone';
}) {
  return (
    <span
      className={cx(
        'inline-grid size-10 shrink-0 place-items-center border-[1.5px]',
        tone === 'ink' && 'border-ink text-ink',
        tone === 'heat' && 'border-accent text-accent',
        tone === 'stone' && 'border-[#ece7dd]/70 text-[#ece7dd]',
        className,
      )}
    >
      <Tamga of={of} className="size-[72%]" />
    </span>
  );
}

/** TEMIR as it was first cut: 𐱅𐰢𐰼, right to left, in the Orkhon script. */
export function Inscription({ className, full }: { className?: string; full?: boolean }) {
  return (
    <span
      className={cx('bengu', className)}
      lang="otk"
      dir="rtl"
      aria-label={full ? 'Temir Kapıg, in Old Turkic script' : 'Temir, in Old Turkic script'}
    >
      {full ? '𐱅𐰢𐰼⁚𐰴𐰯𐰍' : '𐱅𐰢𐰼'}
    </span>
  );
}

/** GitHub's mark (lucide no longer ships brand icons). */
export function GithubMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={cx('size-4', className)} fill="currentColor" aria-hidden>
      <path d="M12 .5a11.5 11.5 0 0 0-3.64 22.41c.58.1.79-.25.79-.56v-2c-3.2.7-3.88-1.37-3.88-1.37-.53-1.33-1.28-1.69-1.28-1.69-1.05-.71.08-.7.08-.7 1.16.08 1.77 1.19 1.77 1.19 1.03 1.77 2.7 1.26 3.36.96.1-.75.4-1.26.73-1.55-2.55-.29-5.24-1.28-5.24-5.68 0-1.26.45-2.28 1.19-3.08-.12-.29-.52-1.46.11-3.05 0 0 .97-.31 3.17 1.18a11 11 0 0 1 5.77 0c2.2-1.49 3.17-1.18 3.17-1.18.63 1.59.23 2.76.11 3.05.74.8 1.19 1.82 1.19 3.08 0 4.41-2.69 5.38-5.25 5.67.41.36.78 1.06.78 2.14v3.17c0 .31.21.67.8.56A11.5 11.5 0 0 0 12 .5Z" />
    </svg>
  );
}
