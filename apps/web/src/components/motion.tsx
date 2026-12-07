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

/** Fades, lifts and un-blurs its children the first time they scroll into view. */
export function Reveal({
  children,
  className,
  delay = 0,
  y = 18,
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
      initial={reduce ? false : { opacity: 0, y, filter: 'blur(6px)' }}
      whileInView={{ opacity: 1, y: 0, filter: 'blur(0px)' }}
      viewport={{ once: true, margin: '0px 0px -12% 0px' }}
      transition={{ duration: 0.9, ease: EASE, delay }}
    >
      {children}
    </Tag>
  );
}

/**
 * A line of words that arrive one after another. Keeps the sentence readable for screen
 * readers (aria-label on the wrapper, words hidden from the accessibility tree).
 */
export function Words({
  text,
  className,
  delay = 0,
  stagger = 0.045,
}: {
  text: string;
  className?: string;
  delay?: number;
  stagger?: number;
}) {
  const ref = useRef<HTMLSpanElement>(null);
  const inView = useInView(ref, { once: true, margin: '0px 0px -10% 0px' });
  const reduce = useReducedMotion();
  const words = text.split(' ');
  return (
    <span ref={ref} className={cx('inline', className)} aria-label={text} role="text">
      {words.map((word, i) => (
        <span key={i} aria-hidden className="inline-block whitespace-pre">
          <motion.span
            className="inline-block"
            initial={reduce ? false : { opacity: 0, y: '0.35em', filter: 'blur(8px)' }}
            animate={inView ? { opacity: 1, y: 0, filter: 'blur(0px)' } : undefined}
            transition={{ duration: 0.8, ease: EASE, delay: delay + i * stagger }}
          >
            {word}
          </motion.span>
          {i < words.length - 1 ? ' ' : ''}
        </span>
      ))}
    </span>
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
