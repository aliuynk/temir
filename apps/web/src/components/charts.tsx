import { useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react';

import { hourLabel, usd } from '../lib/format';
import { cx } from './ui';

/** Categorical slots, in validated order. Color follows the agent, by creation order. */
export const SERIES = [
  'var(--s1)',
  'var(--s2)',
  'var(--s3)',
  'var(--s4)',
  'var(--s5)',
  'var(--s6)',
  'var(--s7)',
  'var(--s8)',
];
export const OTHER = 'var(--ink-3)';

export function seriesColors(ids: string[]): Record<string, string> {
  const out: Record<string, string> = {};
  ids.forEach((id, i) => (out[id] = SERIES[i] ?? OTHER));
  return out;
}

function useWidth<T extends HTMLElement>(): [React.RefObject<T | null>, number] {
  const ref = useRef<T>(null);
  const [width, setWidth] = useState(0);
  useLayoutEffect(() => {
    if (!ref.current) return;
    const observer = new ResizeObserver(([entry]) =>
      setWidth(Math.floor(entry!.contentRect.width)),
    );
    observer.observe(ref.current);
    setWidth(Math.floor(ref.current.getBoundingClientRect().width));
    return () => observer.disconnect();
  }, []);
  return [ref, width];
}

function niceMax(value: number): number {
  if (value <= 0) return 1;
  const exp = 10 ** Math.floor(Math.log10(value));
  const n = value / exp;
  const step = n <= 1 ? 1 : n <= 2 ? 2 : n <= 2.5 ? 2.5 : n <= 5 ? 5 : 10;
  return step * exp;
}

/** Rounded top corners, square at the baseline. */
function columnPath(x: number, y: number, w: number, h: number, r: number): string {
  const radius = Math.min(r, w / 2, h);
  return `M${x},${y + h} L${x},${y + radius} Q${x},${y} ${x + radius},${y} L${x + w - radius},${y} Q${x + w},${y} ${x + w},${y + radius} L${x + w},${y + h} Z`;
}

export function Sparkline({
  values,
  height = 32,
  className,
  tone = 'ink',
}: {
  values: number[];
  height?: number;
  className?: string;
  tone?: 'ink' | 'molten';
}) {
  const [ref, width] = useWidth<HTMLDivElement>();
  const id = useMemo(() => `spark-${Math.random().toString(36).slice(2, 8)}`, []);
  const max = Math.max(1, ...values);
  const step = values.length > 1 ? (width - 8) / (values.length - 1) : 0;
  const points = values.map((v, i) => [4 + i * step, 4 + (height - 8) * (1 - v / max)] as const);
  const line = points
    .map(([x, y], i) => `${i ? 'L' : 'M'}${x.toFixed(1)},${y.toFixed(1)}`)
    .join(' ');
  const last = points.at(-1);
  const stroke = tone === 'molten' ? `url(#${id}-line)` : 'var(--ink-3)';
  return (
    <div ref={ref} className={cx('w-full', className)} style={{ height }} aria-hidden>
      {width > 0 && last && (
        <svg width={width} height={height} className="overflow-visible">
          <defs>
            <linearGradient id={`${id}-line`} x1="0" x2="1" y1="0" y2="0">
              <stop offset="0" stopColor="#ffb057" stopOpacity="0.5" />
              <stop offset="1" stopColor="#ff6a2c" />
            </linearGradient>
            <linearGradient id={`${id}-fill`} x1="0" x2="0" y1="0" y2="1">
              <stop
                offset="0"
                stopColor={tone === 'molten' ? '#ff6a2c' : 'var(--ink-3)'}
                stopOpacity={tone === 'molten' ? 0.35 : 0.16}
              />
              <stop
                offset="1"
                stopColor={tone === 'molten' ? '#ff6a2c' : 'var(--ink-3)'}
                stopOpacity="0"
              />
            </linearGradient>
          </defs>
          <path d={`${line} L${last[0]},${height} L4,${height} Z`} fill={`url(#${id}-fill)`} />
          <path
            d={line}
            fill="none"
            stroke={stroke}
            strokeWidth={2}
            strokeLinejoin="round"
            strokeLinecap="round"
            pathLength={1}
            className="[stroke-dasharray:1] [stroke-dashoffset:1] animate-[draw_1.2s_cubic-bezier(0.22,1,0.36,1)_forwards]"
          />
          <circle
            cx={last[0]}
            cy={last[1]}
            r={4}
            fill="var(--accent)"
            stroke={tone === 'molten' ? '#0c0c0d' : 'var(--surface)'}
            strokeWidth={2}
          />
        </svg>
      )}
    </div>
  );
}

export function Meter({
  value,
  limit,
  className,
}: {
  value: number;
  limit: number | null;
  className?: string;
}) {
  const ratio = limit ? Math.min(1, value / limit) : 0;
  // Ink while there is room; heat as it nears the limit; red once it holds.
  const color = !limit
    ? 'var(--ink-3)'
    : ratio >= 1
      ? 'var(--bad)'
      : ratio >= 0.8
        ? 'linear-gradient(90deg, #ffb057, #ff6a2c 60%, #f0391d)'
        : 'var(--ink)';
  const track = !limit ? 'var(--ink-3)' : ratio >= 1 ? 'var(--bad)' : 'var(--ink)';
  return (
    <div
      className={cx('h-2 w-full overflow-hidden rounded-full', className)}
      style={{ background: `color-mix(in oklab, ${track} 9%, transparent)` }}
      role="meter"
      aria-valuemin={0}
      aria-valuemax={limit ?? 0}
      aria-valuenow={value}
    >
      <div
        className="h-full rounded-full transition-[width] duration-1000 ease-[cubic-bezier(0.22,1,0.36,1)]"
        style={{ width: `${Math.max(limit ? 2 : 0, ratio * 100)}%`, background: color }}
      />
    </div>
  );
}

export function LegendItem({ color, children }: { color: string; children: ReactNode }) {
  return (
    <span className="inline-flex items-center gap-1.5 text-xs text-ink-2">
      <span className="size-2.5 rounded-[3px]" style={{ background: color }} />
      {children}
    </span>
  );
}

export interface StackSeries {
  id: string;
  name: string;
  color: string;
}

export interface StackBucket {
  start: number;
  values: Record<string, number>;
  calls: number;
  denied: number;
}

/** Hourly spend stacked by agent. Per-column hover; table view for exact values. */
/** Short money labels for an axis: $0, $0.01, $0.02, $1.5k. */
function axisUsd(micros: number): string {
  if (micros === 0) return '$0';
  const text = usd(micros, { compact: true });
  return text.includes('.') && !/[kMB]$/.test(text)
    ? text.replace(/0+$/, '').replace(/\.$/, '')
    : text;
}

export function StackedColumns({
  buckets,
  series,
  height = 220,
}: {
  buckets: StackBucket[];
  series: StackSeries[];
  height?: number;
}) {
  const [ref, width] = useWidth<HTMLDivElement>();
  const [hover, setHover] = useState<number | null>(null);
  const padLeft = 52;
  const padBottom = 22;
  const plotH = height - padBottom - 8;
  const plotW = Math.max(0, width - padLeft);
  const totals = buckets.map((b) => series.reduce((n, s) => n + (b.values[s.id] ?? 0), 0));
  const max = niceMax(Math.max(...totals, 1));
  const slot = buckets.length ? plotW / buckets.length : 0;
  const barW = Math.max(4, Math.min(24, slot - 4));
  const ticks = [0, max / 2, max];
  const y = (v: number) => 8 + plotH * (1 - v / max);

  const hovered = hover !== null ? buckets[hover] : null;
  const tooltipLeft =
    hover !== null
      ? Math.min(Math.max(padLeft + hover * slot + slot / 2, 110), Math.max(110, width - 110))
      : 0;

  return (
    <div
      ref={ref}
      className="relative w-full select-none"
      style={{ height }}
      onMouseLeave={() => setHover(null)}
    >
      {width > 0 && (
        <svg width={width} height={height} role="img" aria-label="Spend per hour, stacked by agent">
          {ticks.map((t) => (
            <g key={t}>
              <line
                x1={padLeft}
                x2={width}
                y1={y(t)}
                y2={y(t)}
                stroke={t === 0 ? 'var(--axis)' : 'var(--grid)'}
                strokeWidth={1}
                shapeRendering="crispEdges"
              />
              <text
                x={padLeft - 8}
                y={y(t) + 4}
                textAnchor="end"
                className="num fill-ink-3 text-[11px]"
              >
                {axisUsd(t)}
              </text>
            </g>
          ))}
          {buckets.map((bucket, i) => {
            const x = padLeft + i * slot + (slot - barW) / 2;
            let base = y(0);
            const present = series.filter((s) => (bucket.values[s.id] ?? 0) > 0);
            return (
              <g
                key={bucket.start}
                opacity={hover === null || hover === i ? 1 : 0.45}
                style={{ transition: 'opacity 120ms' }}
              >
                {present.map((s, j) => {
                  const v = bucket.values[s.id] ?? 0;
                  const h = Math.max(1, (v / max) * plotH);
                  const gap = j === 0 ? 0 : 2;
                  const top = base - h;
                  const isTop = j === present.length - 1;
                  const d = isTop
                    ? columnPath(x, top, barW, h - gap, 4)
                    : `M${x},${top} h${barW} v${h - gap} h${-barW} Z`;
                  base = top;
                  return <path key={s.id} d={d} fill={s.color} />;
                })}
                {i % 6 === 0 && (
                  <text
                    x={x + barW / 2}
                    y={height - 6}
                    textAnchor="middle"
                    className="num fill-ink-3 text-[11px]"
                  >
                    {hourLabel(bucket.start)}
                  </text>
                )}
                <rect
                  x={padLeft + i * slot}
                  y={0}
                  width={slot}
                  height={height}
                  fill="transparent"
                  tabIndex={0}
                  aria-label={`${hourLabel(bucket.start)}: ${usd(totals[i] ?? 0)}`}
                  onMouseEnter={() => setHover(i)}
                  onFocus={() => setHover(i)}
                  onBlur={() => setHover(null)}
                />
              </g>
            );
          })}
        </svg>
      )}
      {hovered && (
        <div
          className="pointer-events-none absolute top-0 z-10 w-[220px] -translate-x-1/2 rounded-xl border border-line bg-surface p-3 shadow-xl"
          style={{ left: tooltipLeft }}
        >
          <div className="flex items-baseline justify-between">
            <span className="text-xs text-ink-3">
              {hourLabel(hovered.start)}–{hourLabel(hovered.start + 3_600_000)}
            </span>
            <span className="num text-sm font-semibold">{usd(totals[hover!] ?? 0)}</span>
          </div>
          <div className="mt-2 space-y-1">
            {series
              .filter((s) => (hovered.values[s.id] ?? 0) > 0)
              .map((s) => (
                <div key={s.id} className="flex items-center gap-2 text-xs">
                  <span className="h-0.5 w-3 rounded-full" style={{ background: s.color }} />
                  <span className="min-w-0 flex-1 truncate text-ink-2">{s.name}</span>
                  <span className="num font-medium text-ink">{usd(hovered.values[s.id] ?? 0)}</span>
                </div>
              ))}
          </div>
          <div className="mt-2 flex justify-between border-t border-line pt-2 text-[11px] text-ink-3">
            <span>{hovered.calls} calls</span>
            <span>{hovered.denied} blocked</span>
          </div>
        </div>
      )}
    </div>
  );
}

export function StackedTable({
  buckets,
  series,
}: {
  buckets: StackBucket[];
  series: StackSeries[];
}) {
  const rows = useMemo(() => [...buckets].reverse(), [buckets]);
  return (
    <div className="max-h-[220px] overflow-auto">
      <table className="w-full text-xs">
        <thead className="sticky top-0 bg-surface text-ink-3">
          <tr>
            <th className="py-1.5 text-left font-medium">Hour</th>
            {series.map((s) => (
              <th key={s.id} className="py-1.5 text-right font-medium">
                {s.name}
              </th>
            ))}
            <th className="py-1.5 text-right font-medium">Total</th>
          </tr>
        </thead>
        <tbody className="num">
          {rows.map((b) => (
            <tr key={b.start} className="border-t border-line">
              <td className="py-1.5 text-ink-2">{hourLabel(b.start)}</td>
              {series.map((s) => (
                <td key={s.id} className="py-1.5 text-right">
                  {b.values[s.id] ? usd(b.values[s.id]!) : '—'}
                </td>
              ))}
              <td className="py-1.5 text-right font-medium">
                {usd(series.reduce((n, s) => n + (b.values[s.id] ?? 0), 0))}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/** Animated number that eases to its new value. */
export function useTween(value: number, duration = 600): number {
  const [shown, setShown] = useState(value);
  const from = useRef(value);
  useEffect(() => {
    const start = performance.now();
    const initial = from.current;
    let frame = 0;
    const step = (now: number) => {
      const t = Math.min(1, (now - start) / duration);
      const eased = 1 - (1 - t) ** 3;
      const next = initial + (value - initial) * eased;
      setShown(next);
      if (t < 1) frame = requestAnimationFrame(step);
      else from.current = value;
    };
    frame = requestAnimationFrame(step);
    return () => {
      cancelAnimationFrame(frame);
      from.current = value;
    };
  }, [value, duration]);
  return shown;
}
