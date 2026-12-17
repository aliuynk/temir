import { useInView, useReducedMotion } from 'motion/react';
import { useEffect, useId, useRef, useState } from 'react';

import strokes from '../assets/bengu/strokes-medium.json';
import { cx } from './ui';

type GlyphStrokes = { a: number; s: [string, number][]; f?: string[] };
const DATA = strokes as unknown as { space: number; glyphs: Record<string, GlyphStrokes> };
const GLYPHS = DATA.glyphs;

const EM = 1000; // the SVG is drawn at one font unit per user unit
const CAP = 700;

interface Cut {
  d: string;
  x: number;
  y: number;
  width: number;
  at: number;
  fill?: boolean;
}

/**
 * Text that is cut into the page stroke by stroke.
 *
 * Temir Bengü is drawn as strokes, the way the Orkhon inscriptions were chiselled, and the
 * font ships with those strokes as data. This lays the line out as real text, then reveals
 * each letter through a mask that follows its strokes in the order they are cut. When
 * `stop` is set, the heat lozenge is struck last.
 *
 * The SVG is hidden from assistive tech: put the same words in a visually hidden span.
 */
export function Carved({
  lines,
  stop = false,
  className,
  delay = 0,
  pace = 1,
  leading = 0.94,
  tracking = 0.012,
  align = 'left',
  onDone,
}: {
  lines: string[];
  stop?: boolean;
  className?: string;
  delay?: number;
  /** Seconds between strokes, as a multiple of the default. */
  pace?: number;
  leading?: number;
  tracking?: number;
  align?: 'left' | 'center';
  onDone?: () => void;
}) {
  const id = useId().replace(/[^a-zA-Z0-9]/g, '');
  const svgRef = useRef<SVGSVGElement>(null);
  const inView = useInView(svgRef, { once: true, margin: '0px 0px -8% 0px' });
  const reduce = useReducedMotion();
  const [layout, setLayout] = useState<{
    width: number;
    cuts: Cut[];
    total: number;
    shifts: number[];
  } | null>(null);
  const [done, setDone] = useState(false);
  const text = lines.map((l) => l.toUpperCase());
  const key = text.join('\n') + (stop ? '.' : '');
  const lineHeight = leading * EM;
  const height = (text.length - 1) * lineHeight + CAP + 150;
  const baseline = (i: number) => CAP + 40 + i * lineHeight;

  useEffect(() => {
    let alive = true;
    setLayout(null);
    setDone(false);
    void document.fonts.load(`500 48px "Temir Bengu"`).then(() => {
      if (!alive || !svgRef.current) return;
      const nodes = svgRef.current.querySelectorAll<SVGTextElement>('text[data-line]');
      let width = 0;
      const cuts: Cut[] = [];
      const shifts: number[] = [];
      let at = 0;
      const step = 0.042 * pace;
      nodes.forEach((node) => {
        width = Math.max(width, node.getComputedTextLength());
      });
      nodes.forEach((node, li) => {
        const chars = [...(text[li] ?? '')];
        const isLast = li === text.length - 1;
        const all = isLast && stop ? [...chars, '.'] : chars;
        const shift = align === 'center' ? (width - node.getComputedTextLength()) / 2 : 0;
        shifts.push(shift);
        let index = 0;
        for (const ch of all) {
          const g = GLYPHS[ch];
          if (g && ch !== ' ') {
            const p = node.getStartPositionOfChar(index);
            const struck = isLast && stop && index === all.length - 1;
            for (const [d, w] of g.s) {
              cuts.push({ d, x: p.x + shift, y: p.y, width: w + 16, at });
              at += step;
            }
            for (const d of g.f ?? []) {
              cuts.push({
                d,
                x: p.x + shift,
                y: p.y,
                width: 0,
                at: struck ? at + 0.28 : at,
                fill: true,
              });
              at += struck ? 0.28 : step;
            }
          }
          index += ch.length;
        }
      });
      setLayout({ width, cuts, total: at + 0.75, shifts });
      // The measured line can differ slightly from the estimate; anything tracking scroll
      // positions (the gate scene) should measure again.
      requestAnimationFrame(() => window.dispatchEvent(new Event('resize')));
    });
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, pace, align]);

  const run = !!layout && inView && !reduce;
  useEffect(() => {
    if (!layout || !inView) return;
    if (reduce) {
      setDone(true);
      onDone?.();
      return;
    }
    const timer = setTimeout(
      () => {
        setDone(true);
        onDone?.();
      },
      (delay + layout.total) * 1000,
    );
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [layout, inView, reduce, delay]);

  // Until the font has loaded and the line is measured, hold the space its advances add up
  // to (kerning aside), so the page does not move when the letters arrive.
  const estimate = Math.max(
    ...text.map((line, i) =>
      [...(stop && i === text.length - 1 ? `${line}.` : line)].reduce(
        (sum, ch) => sum + (ch === ' ' ? DATA.space : (GLYPHS[ch]?.a ?? 600)) + tracking * EM,
        0,
      ),
    ),
  );
  const width = layout?.width ?? estimate * 0.985;
  const masked = !done && !reduce;
  return (
    <svg
      ref={svgRef}
      aria-hidden
      viewBox={`0 0 ${Math.ceil(width)} ${Math.ceil(height)}`}
      className={cx('block h-auto w-full overflow-visible', className)}
      style={{ visibility: layout ? 'visible' : 'hidden' }}
    >
      {masked && layout && (
        <defs>
          <mask
            id={id}
            maskUnits="userSpaceOnUse"
            x={-200}
            y={-200}
            width={width + 400}
            height={height + 400}
          >
            {layout.cuts.map((c, i) =>
              c.fill ? (
                <path
                  key={i}
                  d={c.d}
                  transform={`translate(${c.x} ${c.y})`}
                  fill="#fff"
                  style={{
                    transformBox: 'fill-box',
                    transformOrigin: 'center',
                    opacity: 0,
                    animation: run
                      ? `strike 520ms cubic-bezier(0.2,1.4,0.3,1) ${delay + c.at}s both`
                      : undefined,
                  }}
                />
              ) : (
                <path
                  key={i}
                  d={c.d}
                  transform={`translate(${c.x} ${c.y})`}
                  fill="none"
                  stroke="#fff"
                  strokeWidth={c.width}
                  strokeLinecap="square"
                  strokeLinejoin="miter"
                  strokeMiterlimit={12}
                  pathLength={1}
                  strokeDasharray="1.02 1.02"
                  strokeDashoffset={1.02}
                  style={{
                    animation: run
                      ? `draw 560ms cubic-bezier(0.3,0,0.2,1) ${delay + c.at}s forwards`
                      : undefined,
                  }}
                />
              ),
            )}
          </mask>
        </defs>
      )}
      <g mask={masked && layout ? `url(#${id})` : undefined}>
        {text.map((line, i) => (
          <text
            key={i}
            data-line
            x={0}
            y={baseline(i)}
            transform={layout?.shifts[i] ? `translate(${layout.shifts[i]} 0)` : undefined}
            textAnchor="start"
            fill="currentColor"
            style={{
              fontFamily: '"Temir Bengu"',
              fontWeight: 500,
              fontSize: EM,
              letterSpacing: `${tracking}em`,
              fontKerning: 'normal',
            }}
          >
            {line}
            {stop && i === text.length - 1 && <tspan fill="var(--accent)">.</tspan>}
          </text>
        ))}
      </g>
    </svg>
  );
}
