import { useReducedMotion, type MotionValue } from 'motion/react';
import { forwardRef, useEffect, useImperativeHandle, useRef } from 'react';

import { cx } from './ui';

export interface EmbersHandle {
  /** Throws sparks from a point in the canvas's own CSS pixels. */
  burst(x: number, y: number, count?: number): void;
}

interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  max: number;
  size: number;
  hue: number;
  spark: boolean;
  seed: number;
}

/**
 * Rising embers on a canvas, the heat of the scene. `heat` (0..1) sets how many rise and
 * how bright; `burst()` throws a shower of sparks. Runs only while visible, draws nothing
 * for people who ask for reduced motion, and caps the pixel ratio to stay light.
 */
export const Embers = forwardRef<
  EmbersHandle,
  { heat: MotionValue<number> | number; className?: string; density?: number }
>(function Embers({ heat, className, density = 1 }, handle) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const particles = useRef<Particle[]>([]);
  const reduce = useReducedMotion();
  const heatRef = useRef(heat);
  heatRef.current = heat;

  useImperativeHandle(handle, () => ({
    burst(x, y, count = 90) {
      if (reduce) return;
      for (let i = 0; i < count; i++) {
        const angle = -Math.PI / 2 + (Math.random() - 0.5) * Math.PI * 1.5;
        const speed = 2 + Math.random() * 7;
        particles.current.push({
          x,
          y,
          vx: Math.cos(angle) * speed,
          vy: Math.sin(angle) * speed,
          life: 0,
          max: 26 + Math.random() * 34,
          size: 0.8 + Math.random() * 1.4,
          hue: 28 + Math.random() * 22,
          spark: true,
          seed: Math.random() * 100,
        });
      }
    },
  }));

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || reduce) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    let width = 0;
    let height = 0;
    let frame = 0;
    let running = false;
    let visible = false;
    const dpr = Math.min(window.devicePixelRatio || 1, 1.5);

    const resize = () => {
      const rect = canvas.getBoundingClientRect();
      width = rect.width;
      height = rect.height;
      canvas.width = Math.round(width * dpr);
      canvas.height = Math.round(height * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    resize();
    const ro = new ResizeObserver(resize);
    ro.observe(canvas);

    const readHeat = () => {
      const h = heatRef.current;
      return typeof h === 'number' ? h : h.get();
    };

    let warmth = Math.max(0, Math.min(1, readHeat()));
    const step = () => {
      frame = requestAnimationFrame(step);
      const h = Math.max(0, Math.min(1, readHeat()));
      // Existing embers dim with the heat, a little slower than it falls, so the fire cools.
      warmth += (h - warmth) * 0.04;
      const glow = 0.3 + 0.7 * Math.min(1, warmth * 2.2);
      const list = particles.current;
      // Spawn along the bottom edge; more and hotter as the heat rises.
      const rate = (0.25 + h * 3.2) * density * Math.max(0.5, width / 1200);
      let spawn = Math.floor(rate) + (Math.random() < rate % 1 ? 1 : 0);
      while (spawn-- > 0 && list.length < 420) {
        list.push({
          x: Math.random() * width,
          y: height + 6,
          vx: (Math.random() - 0.5) * 0.4,
          vy: -(0.5 + Math.random() * (0.9 + h * 2.2)),
          life: 0,
          max: 140 + Math.random() * 200,
          size: 0.6 + Math.random() * (1.3 + h * 1.2),
          hue: 18 + Math.random() * 26 + h * 6,
          spark: false,
          seed: Math.random() * 100,
        });
      }

      ctx.clearRect(0, 0, width, height);
      ctx.globalCompositeOperation = 'lighter';
      for (let i = list.length - 1; i >= 0; i--) {
        const p = list[i]!;
        p.life += 1;
        if (p.spark) {
          p.vy += 0.22;
          p.vx *= 0.97;
        } else {
          p.vx += Math.sin((p.life + p.seed * 10) * 0.03) * 0.015;
          p.vy -= 0.004;
        }
        const px = p.x;
        const py = p.y;
        p.x += p.vx;
        p.y += p.vy;
        const t = p.life / p.max;
        if (t >= 1 || p.y < -20 || p.x < -20 || p.x > width + 20) {
          list.splice(i, 1);
          continue;
        }
        const flicker = 0.75 + Math.sin(p.life * 0.4 + p.seed) * 0.25;
        const alpha = (p.spark ? 1 - t : Math.sin(Math.PI * t) * glow) * flicker;
        const light = p.spark ? 70 - t * 20 : 52 + (1 - t) * 18;
        if (p.spark) {
          ctx.strokeStyle = `hsla(${p.hue}, 100%, ${light}%, ${alpha})`;
          ctx.lineWidth = p.size;
          ctx.beginPath();
          ctx.moveTo(px, py);
          ctx.lineTo(p.x, p.y);
          ctx.stroke();
        } else {
          ctx.fillStyle = `hsla(${p.hue}, 100%, ${light}%, ${alpha * 0.12})`;
          ctx.beginPath();
          ctx.arc(p.x, p.y, p.size * 3.2, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = `hsla(${p.hue}, 100%, ${light + 12}%, ${alpha})`;
          ctx.beginPath();
          ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
          ctx.fill();
        }
      }
      ctx.globalCompositeOperation = 'source-over';
    };

    const sync = () => {
      const should = visible && document.visibilityState === 'visible';
      if (should && !running) {
        running = true;
        frame = requestAnimationFrame(step);
      } else if (!should && running) {
        running = false;
        cancelAnimationFrame(frame);
      }
    };
    const io = new IntersectionObserver(([entry]) => {
      visible = !!entry?.isIntersecting;
      sync();
    });
    io.observe(canvas);
    document.addEventListener('visibilitychange', sync);
    return () => {
      cancelAnimationFrame(frame);
      io.disconnect();
      ro.disconnect();
      document.removeEventListener('visibilitychange', sync);
    };
  }, [reduce, density]);

  return (
    <canvas
      ref={canvasRef}
      aria-hidden
      className={cx('pointer-events-none absolute inset-0 h-full w-full', className)}
    />
  );
});
