import {
  animate,
  motion,
  useInView,
  useMotionValue,
  useReducedMotion,
  useTransform,
  type MotionValue,
} from 'motion/react';
import { useEffect, useRef, useState, type ReactNode } from 'react';

import { cx } from './ui';

/** The one entrance curve: quick to start, long soft landing. */
export const EASE = [0.22, 1, 0.36, 1] as const;

/** Lifts its children into place the first time they scroll into view. */
export function Reveal({
  children,
  className,
  delay = 0,
  y = 14,
  as = 'div',
}: {
  children: ReactNode;
  className?: string;
  delay?: number;
  y?: number;
  as?: 'div' | 'li' | 'section' | 'span' | 'p';
}) {
  const reduce = useReducedMotion();
  const Tag = motion[as] as typeof motion.div;
  return (
    <Tag
      className={className}
      initial={reduce ? false : { opacity: 0, y }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true, margin: '0px 0px -12% 0px' }}
      transition={{ duration: 0.7, ease: EASE, delay }}
    >
      {children}
    </Tag>
  );
}

/**
 * A line that is cut into the page: revealed from its first letter to its last, the way a
 * chisel travels, the first time it scrolls into view. The text stays in the DOM, so it is
 * read and selected as normal.
 */
export function Cut({
  children,
  className,
  delay = 0,
  duration = 0.95,
}: {
  children: ReactNode;
  className?: string;
  delay?: number;
  duration?: number;
}) {
  const ref = useRef<HTMLSpanElement>(null);
  const inView = useInView(ref, { once: true, margin: '0px 0px -10% 0px' });
  const reduce = useReducedMotion();
  return (
    <motion.span
      ref={ref}
      className={cx('block', className)}
      initial={reduce ? false : { clipPath: 'inset(-10% 100% -10% 0)' }}
      animate={inView ? { clipPath: 'inset(-10% -3% -10% 0)' } : undefined}
      transition={{ duration, ease: [0.5, 0, 0.15, 1], delay }}
    >
      {children}
    </motion.span>
  );
}

/** Counts up to `value` once visible. `format` renders the in-between numbers. */
export function CountUp({
  value,
  format = (n) => Math.round(n).toLocaleString('en-US'),
  duration = 1.6,
  className,
}: {
  value: number;
  format?: (n: number) => string;
  duration?: number;
  className?: string;
}) {
  const ref = useRef<HTMLSpanElement>(null);
  const inView = useInView(ref, { once: true });
  const reduce = useReducedMotion();
  const mv = useMotionValue(reduce ? value : 0);
  const [text, setText] = useState(format(reduce ? value : 0));
  useEffect(() => mv.on('change', (v) => setText(format(v))), [mv, format]);
  useEffect(() => {
    if (!inView || reduce) return;
    const controls = animate(mv, value, { duration, ease: EASE });
    return () => controls.stop();
  }, [inView, value, duration, mv, reduce]);
  return (
    <span ref={ref} className={cx('num', className)}>
      {text}
    </span>
  );
}

/** Maps a progress value into [0, 1] over a window, clamped. */
export function useWindow(progress: MotionValue<number>, from: number, to: number) {
  return useTransform(progress, [from, to], [0, 1], { clamp: true });
}

/** Mounts children only once they are about to scroll into view; for heavy decorations. */
export function WhenNear({ children, className }: { children: ReactNode; className?: string }) {
  const ref = useRef<HTMLDivElement>(null);
  const near = useInView(ref, { margin: '200px 0px', once: true });
  return (
    <div ref={ref} className={className}>
      {near ? children : null}
    </div>
  );
}
