import { Check, Copy, Loader2, X } from 'lucide-react';
import {
  forwardRef,
  useEffect,
  useState,
  type ButtonHTMLAttributes,
  type InputHTMLAttributes,
  type ReactNode,
  type SelectHTMLAttributes,
} from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion } from 'motion/react';

export function cx(...parts: (string | false | null | undefined)[]): string {
  return parts.filter(Boolean).join(' ');
}

type Variant = 'primary' | 'accent' | 'secondary' | 'ghost' | 'danger' | 'ink';
type Size = 'sm' | 'md' | 'lg';

/*
 * Buttons are pills. Primary is solid ink (black on paper, white on iron) so the one
 * molten color stays rare; `accent` is for the few moments that should glow.
 */
const variants: Record<Variant, string> = {
  primary:
    'bg-ink text-page hover:bg-ink/88 active:bg-ink/80 shadow-[inset_0_1px_0_rgb(255_255_255/0.14),0_1px_2px_rgb(0_0_0/0.12)]',
  ink: 'bg-ink text-page hover:bg-ink/88 active:bg-ink/80',
  accent:
    'bg-accent text-white hover:brightness-[1.06] active:brightness-95 shadow-[inset_0_1px_0_rgb(255_255_255/0.25),0_8px_24px_-8px_color-mix(in_oklab,var(--accent)_70%,transparent)]',
  secondary:
    'bg-surface text-ink ring-1 ring-line ring-inset hover:ring-line-strong hover:bg-surface-2 shadow-[0_1px_2px_rgb(0_0_0/0.04)]',
  ghost: 'text-ink-2 hover:text-ink hover:bg-surface-2',
  danger: 'bg-surface text-bad-ink ring-1 ring-line ring-inset hover:bg-bad-wash hover:ring-bad/40',
};
const sizes: Record<Size, string> = {
  sm: 'h-8 px-3.5 text-[13px] gap-1.5',
  md: 'h-9 px-4 text-sm gap-2',
  lg: 'h-12 px-6 text-[15px] gap-2',
};

export const Button = forwardRef<
  HTMLButtonElement,
  ButtonHTMLAttributes<HTMLButtonElement> & {
    variant?: Variant;
    size?: Size;
    loading?: boolean;
    icon?: ReactNode;
  }
>(function Button(
  { variant = 'secondary', size = 'md', loading, icon, className, children, disabled, ...rest },
  ref,
) {
  return (
    <button
      ref={ref}
      disabled={disabled || loading}
      className={cx(
        'inline-flex shrink-0 select-none items-center justify-center rounded-full font-medium whitespace-nowrap transition-[background,box-shadow,color,filter,opacity,transform] duration-200 ease-out active:scale-[0.97] disabled:pointer-events-none disabled:opacity-50',
        variants[variant],
        sizes[size],
        className,
      )}
      {...rest}
    >
      {loading ? <Loader2 className="size-4 animate-spin" /> : icon}
      {children}
    </button>
  );
});

export function Card({
  className,
  children,
  ...rest
}: { className?: string; children: ReactNode } & React.HTMLAttributes<HTMLDivElement>) {
  return (
    <div
      className={cx('rounded-[18px] border border-line bg-surface shadow-card', className)}
      {...rest}
    >
      {children}
    </div>
  );
}

export function CardHeader({
  title,
  subtitle,
  action,
}: {
  title: ReactNode;
  subtitle?: ReactNode;
  action?: ReactNode;
}) {
  return (
    <div className="flex items-start justify-between gap-4 px-5 pt-4.5 pb-3">
      <div className="min-w-0">
        <h3 className="text-[15px] font-semibold tracking-[-0.015em]">{title}</h3>
        {subtitle && <p className="mt-0.5 text-[13px] text-ink-3">{subtitle}</p>}
      </div>
      {action && <div className="flex shrink-0 items-center gap-2">{action}</div>}
    </div>
  );
}

type Tone = 'neutral' | 'good' | 'warn' | 'bad' | 'accent';
const tones: Record<Tone, string> = {
  neutral: 'bg-surface-2 text-ink-2 border-line',
  good: 'bg-good-wash text-good-ink border-good/15',
  warn: 'bg-warn-wash text-warn-ink border-warn/25',
  bad: 'bg-bad-wash text-bad-ink border-bad/15',
  accent: 'bg-accent-wash text-accent-ink border-accent/20',
};

export function Badge({
  tone = 'neutral',
  icon,
  children,
  className,
}: {
  tone?: Tone;
  icon?: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  return (
    <span
      className={cx(
        'inline-flex h-6 items-center gap-1 rounded-full border px-2.5 text-xs font-medium whitespace-nowrap',
        tones[tone],
        className,
      )}
    >
      {icon}
      {children}
    </span>
  );
}

export function Field({
  label,
  hint,
  error,
  children,
}: {
  label: ReactNode;
  hint?: ReactNode;
  error?: string | null;
  children: ReactNode;
}) {
  return (
    <label className="block">
      <span className="mb-1.5 block text-[13px] font-medium text-ink">{label}</span>
      {children}
      {error ? (
        <span className="mt-1.5 block text-xs text-bad-ink">{error}</span>
      ) : hint ? (
        <span className="mt-1.5 block text-xs text-ink-3">{hint}</span>
      ) : null}
    </label>
  );
}

const inputClass =
  'h-10 w-full rounded-xl border border-line bg-surface px-3.5 text-sm text-ink placeholder:text-ink-3 shadow-[0_1px_2px_rgb(0_0_0/0.03)] transition-[border,box-shadow] duration-200 outline-none hover:border-line-strong focus:border-ink/40 focus:ring-4 focus:ring-ink/[0.06]';

export const Input = forwardRef<
  HTMLInputElement,
  InputHTMLAttributes<HTMLInputElement> & { prefix?: string; suffix?: string }
>(function Input({ className, prefix, suffix, ...rest }, ref) {
  if (!prefix && !suffix)
    return <input ref={ref} className={cx(inputClass, className)} {...rest} />;
  return (
    <div className="relative">
      {prefix && (
        <span className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-sm text-ink-3">
          {prefix}
        </span>
      )}
      <input
        ref={ref}
        className={cx(inputClass, prefix && 'pl-7', suffix && 'pr-14', 'num', className)}
        {...rest}
      />
      {suffix && (
        <span className="pointer-events-none absolute top-1/2 right-3 -translate-y-1/2 text-xs text-ink-3">
          {suffix}
        </span>
      )}
    </div>
  );
});

export function Select({ className, children, ...rest }: SelectHTMLAttributes<HTMLSelectElement>) {
  return (
    <select
      className={cx(
        inputClass,
        'appearance-none bg-[length:16px] bg-[right_10px_center] bg-no-repeat pr-8',
        className,
      )}
      style={{
        backgroundImage: `url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='%238a8679' stroke-width='2'%3E%3Cpath d='m6 9 6 6 6-6'/%3E%3C/svg%3E")`,
      }}
      {...rest}
    >
      {children}
    </select>
  );
}

export function Switch({
  checked,
  onChange,
  label,
  disabled,
}: {
  checked: boolean;
  onChange: (value: boolean) => void;
  label?: string;
  disabled?: boolean;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className={cx(
        'relative inline-flex h-[22px] w-[38px] shrink-0 items-center rounded-full transition-colors duration-300 disabled:opacity-50',
        checked ? 'bg-ink' : 'bg-line-strong',
      )}
    >
      <span
        className={cx(
          'inline-block size-[18px] rounded-full bg-page shadow-[0_1px_3px_rgb(0_0_0/0.25)] transition-transform duration-300 ease-[cubic-bezier(0.34,1.56,0.64,1)]',
          checked ? 'translate-x-[18px]' : 'translate-x-0.5',
        )}
      />
    </button>
  );
}

let segmentedId = 0;

export function Segmented<T extends string>({
  value,
  options,
  onChange,
  size = 'md',
}: {
  value: T;
  options: { value: T; label: ReactNode }[];
  onChange: (v: T) => void;
  size?: 'sm' | 'md';
}) {
  const [id] = useState(() => `seg-${++segmentedId}`);
  return (
    <div className="inline-flex rounded-full border border-line bg-surface-2 p-0.5">
      {options.map((option) => (
        <button
          key={option.value}
          type="button"
          onClick={() => onChange(option.value)}
          className={cx(
            'relative rounded-full px-3 font-medium transition-colors duration-200',
            size === 'sm' ? 'h-6 text-xs' : 'h-7 text-[13px]',
            value === option.value ? 'text-ink' : 'text-ink-3 hover:text-ink',
          )}
        >
          {value === option.value && (
            <motion.span
              layoutId={id}
              className="absolute inset-0 rounded-full bg-surface shadow-[0_1px_3px_rgb(0_0_0/0.1)] ring-1 ring-line"
              transition={{ type: 'spring', stiffness: 500, damping: 38 }}
            />
          )}
          <span className="relative">{option.label}</span>
        </button>
      ))}
    </div>
  );
}

export function CopyButton({
  value,
  label = 'Copy',
  className,
  variant = 'secondary',
}: {
  value: string;
  label?: string;
  className?: string;
  variant?: Variant;
}) {
  const [copied, setCopied] = useState(false);
  return (
    <Button
      type="button"
      size="sm"
      variant={variant}
      className={className}
      icon={copied ? <Check className="size-3.5 text-good-ink" /> : <Copy className="size-3.5" />}
      onClick={() => {
        void navigator.clipboard.writeText(value).then(() => {
          setCopied(true);
          setTimeout(() => setCopied(false), 1400);
        });
      }}
    >
      {copied ? 'Copied' : label}
    </Button>
  );
}

export function Secret({ value }: { value: string }) {
  return (
    <div className="flex items-center gap-2 rounded-2xl border border-accent/30 bg-accent-wash p-2 pl-4">
      <code className="min-w-0 flex-1 truncate font-mono text-[13px] text-ink">{value}</code>
      <CopyButton value={value} variant="accent" />
    </div>
  );
}

function useEscape(open: boolean, onClose: () => void) {
  useEffect(() => {
    if (!open) return;
    const handler = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', handler);
    document.body.style.overflow = 'hidden';
    return () => {
      window.removeEventListener('keydown', handler);
      document.body.style.overflow = '';
    };
  }, [open, onClose]);
}

const overlay = {
  initial: { opacity: 0 },
  animate: { opacity: 1 },
  exit: { opacity: 0 },
  transition: { duration: 0.22 },
};
const spring = { type: 'spring', stiffness: 420, damping: 40, mass: 0.9 } as const;

export function Drawer({
  open,
  onClose,
  title,
  subtitle,
  children,
  footer,
  width = 560,
}: {
  open: boolean;
  onClose: () => void;
  title: ReactNode;
  subtitle?: ReactNode;
  children: ReactNode;
  footer?: ReactNode;
  width?: number;
}) {
  useEscape(open, onClose);
  return createPortal(
    <AnimatePresence>
      {open && (
        <div className="fixed inset-0 z-50" key="drawer">
          <motion.div
            {...overlay}
            className="absolute inset-0 bg-black/30 backdrop-blur-[3px]"
            onClick={onClose}
          />
          <motion.aside
            initial={{ x: 48, opacity: 0 }}
            animate={{ x: 0, opacity: 1 }}
            exit={{ x: 48, opacity: 0, transition: { duration: 0.18, ease: 'easeIn' } }}
            transition={spring}
            className="absolute top-2 right-2 bottom-2 flex max-w-[calc(100%-16px)] flex-col overflow-hidden rounded-[22px] border border-line bg-surface shadow-pop"
            style={{ width }}
            role="dialog"
            aria-modal="true"
          >
            <header className="flex items-start justify-between gap-4 border-b border-line px-6 py-4">
              <div className="min-w-0">
                <h2 className="truncate text-lg font-semibold tracking-[-0.02em]">{title}</h2>
                {subtitle && <div className="mt-0.5 text-[13px] text-ink-3">{subtitle}</div>}
              </div>
              <button
                onClick={onClose}
                className="-mr-2 grid size-8 place-items-center rounded-full text-ink-3 transition-colors hover:bg-surface-2 hover:text-ink"
                aria-label="Close"
              >
                <X className="size-4" />
              </button>
            </header>
            <div className="min-h-0 flex-1 overflow-y-auto">{children}</div>
            {footer && (
              <footer className="flex items-center justify-end gap-2 border-t border-line px-6 py-3">
                {footer}
              </footer>
            )}
          </motion.aside>
        </div>
      )}
    </AnimatePresence>,
    document.body,
  );
}

export function Modal({
  open,
  onClose,
  title,
  subtitle,
  children,
  footer,
  width = 520,
}: {
  open: boolean;
  onClose: () => void;
  title: ReactNode;
  subtitle?: ReactNode;
  children: ReactNode;
  footer?: ReactNode;
  width?: number;
}) {
  useEscape(open, onClose);
  return createPortal(
    <AnimatePresence>
      {open && (
        <div className="fixed inset-0 z-50 grid place-items-center overflow-y-auto p-4" key="modal">
          <motion.div
            {...overlay}
            className="fixed inset-0 bg-black/35 backdrop-blur-[3px]"
            onClick={onClose}
          />
          <motion.div
            initial={{ opacity: 0, y: 14, scale: 0.97 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 8, scale: 0.98, transition: { duration: 0.15 } }}
            transition={spring}
            className="relative w-full rounded-[22px] border border-line bg-surface shadow-pop"
            style={{ maxWidth: width }}
            role="dialog"
            aria-modal="true"
          >
            <header className="flex items-start justify-between gap-4 px-6 pt-5 pb-1">
              <div>
                <h2 className="text-lg font-semibold tracking-[-0.02em]">{title}</h2>
                {subtitle && <p className="mt-1 text-[13px] text-ink-3">{subtitle}</p>}
              </div>
              <button
                onClick={onClose}
                className="-mr-2 grid size-8 place-items-center rounded-full text-ink-3 transition-colors hover:bg-surface-2 hover:text-ink"
                aria-label="Close"
              >
                <X className="size-4" />
              </button>
            </header>
            <div className="px-6 py-4">{children}</div>
            {footer && (
              <footer className="flex items-center justify-end gap-2 border-t border-line px-6 py-3">
                {footer}
              </footer>
            )}
          </motion.div>
        </div>
      )}
    </AnimatePresence>,
    document.body,
  );
}

export function Empty({
  icon,
  title,
  children,
  action,
}: {
  icon?: ReactNode;
  title: ReactNode;
  children?: ReactNode;
  action?: ReactNode;
}) {
  return (
    <div className="flex flex-col items-center justify-center px-6 py-12 text-center">
      {icon && (
        <div className="mb-4 grid size-12 place-items-center rounded-2xl border border-line bg-surface-2 text-ink-2 shadow-card">
          {icon}
        </div>
      )}
      <h4 className="text-[16px] font-semibold tracking-[-0.015em]">{title}</h4>
      {children && (
        <p className="mt-1.5 max-w-sm text-[13.5px] leading-relaxed text-ink-3">{children}</p>
      )}
      {action && <div className="mt-5">{action}</div>}
    </div>
  );
}

export function Spinner({ className }: { className?: string }) {
  return <Loader2 className={cx('size-4 animate-spin text-ink-3', className)} />;
}

export function Kbd({ children }: { children: ReactNode }) {
  return (
    <kbd className="rounded-md border border-line bg-surface-2 px-1.5 py-0.5 font-mono text-[11px] text-ink-2">
      {children}
    </kbd>
  );
}

export function Callout({
  tone = 'neutral',
  icon,
  title,
  children,
  action,
}: {
  tone?: Tone;
  icon?: ReactNode;
  title?: ReactNode;
  children: ReactNode;
  action?: ReactNode;
}) {
  return (
    <div
      className={cx('flex items-start gap-3 rounded-2xl border px-4 py-3 text-[13px]', tones[tone])}
    >
      {icon && <span className="mt-0.5 shrink-0">{icon}</span>}
      <div className="min-w-0 flex-1">
        {title && <div className="font-semibold">{title}</div>}
        <div className={cx(title ? 'mt-0.5' : '', 'opacity-90')}>{children}</div>
      </div>
      {action}
    </div>
  );
}
