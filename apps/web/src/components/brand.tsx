import { cx } from './ui';

export function Mark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 32 32" className={cx('size-7', className)} aria-hidden>
      <rect width="32" height="32" rx="8" fill="var(--ink)" />
      <path d="M8 9h16v4h-6v11h-4V13H8z" fill="var(--accent)" />
    </svg>
  );
}

export function Logo({
  className,
  tone = 'auto',
}: {
  className?: string;
  tone?: 'auto' | 'light';
}) {
  return (
    <span className={cx('inline-flex items-center gap-2', className)}>
      <svg viewBox="0 0 32 32" className="size-7" aria-hidden>
        <rect width="32" height="32" rx="8" fill={tone === 'light' ? '#f0eee8' : 'var(--ink)'} />
        <path d="M8 9h16v4h-6v11h-4V13H8z" fill="var(--accent)" />
      </svg>
      <span
        className={cx(
          'text-[17px] font-semibold tracking-[-0.02em]',
          tone === 'light' ? 'text-[#f0eee8]' : 'text-ink',
        )}
      >
        temir
      </span>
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
