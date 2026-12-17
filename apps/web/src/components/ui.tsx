import { Check, Copy, X } from 'lucide-react';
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
 * Buttons are small slabs: square, flat, lettered in Temir Bengü capitals. Primary is iron
 * so the one colour stays rare; `accent` is heat, for the one action a page is about.
 */
const variants: Record<Variant, string> = {
  primary: 'bg-ink text-page hover:bg-accent hover:text-white active:bg-accent-ink',
  ink: 'bg-ink text-page hover:bg-accent hover:text-white active:bg-accent-ink',
  accent: 'bg-accent text-white hover:bg-ink hover:text-page active:bg-ink/85',
  secondary:
    'bg-transparent text-ink ring-[1.5px] ring-ink/80 ring-inset hover:bg-ink hover:text-page',
  ghost: 'text-ink-2 hover:text-ink hover:bg-surface-3/70',
  danger:
    'bg-transparent text-bad-ink ring-[1.5px] ring-bad/60 ring-inset hover:bg-bad hover:text-white',
};
const sizes: Record<Size, string> = {
  sm: 'h-8 px-3 text-[11.5px] gap-1.5',
  md: 'h-9 px-4 text-[12.5px] gap-2',
  lg: 'h-12 px-6 text-[14px] gap-2.5',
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
        'bengu inline-flex shrink-0 select-none items-center justify-center tracking-[0.11em] whitespace-nowrap uppercase transition-[background,box-shadow,color,opacity] duration-150 ease-out disabled:pointer-events-none disabled:opacity-45',
        variants[variant],
        sizes[size],
        className,
      )}
      {...rest}
    >
      {loading ? <Spinner className="size-3.5 text-current" /> : icon}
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
    <div className={cx('border border-line bg-surface', className)} {...rest}>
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
        <h3 className="text-[13.5px]">{title}</h3>
        {subtitle && <p className="mt-0.5 text-[13px] text-ink-3">{subtitle}</p>}
      </div>
      {action && <div className="flex shrink-0 items-center gap-2">{action}</div>}
    </div>
  );
}

type Tone = 'neutral' | 'good' | 'warn' | 'bad' | 'accent';
const tones: Record<Tone, string> = {
  neutral: 'bg-surface-2 text-ink-2 border-line-strong/70',
  good: 'bg-good-wash text-good-ink border-good/35',
  warn: 'bg-warn-wash text-warn-ink border-warn/45',
  bad: 'bg-bad-wash text-bad-ink border-bad/40',
  accent: 'bg-accent-wash text-accent-ink border-accent/45',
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
        'inline-flex h-[22px] items-center gap-1 border px-2 text-[11.5px] font-medium whitespace-nowrap',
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
      <span className="eyebrow mb-1.5 block !text-[11px] text-ink-2">{label}</span>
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
  'h-10 w-full border border-line-strong bg-surface px-3 text-sm text-ink placeholder:text-ink-3 transition-[border,box-shadow] duration-150 outline-none hover:border-ink/55 focus:border-ink focus:shadow-[inset_0_-2px_0_var(--ink)]';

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
        backgroundImage: `url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='%23696a6b' stroke-width='2.4' stroke-linejoin='miter'%3E%3Cpath d='m6 9 6 6 6-6'/%3E%3C/svg%3E")`,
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
        'relative inline-flex h-[20px] w-[38px] shrink-0 items-center transition-colors duration-200 disabled:opacity-50',
        checked ? 'bg-ink' : 'bg-line-strong',
      )}
    >
      <span
        className={cx(
          'inline-block h-[14px] w-[15px] transition-[transform,background] duration-200 ease-out',
          checked ? 'translate-x-[20px] bg-accent' : 'translate-x-[3px] bg-page',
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
    <div className="inline-flex border border-line-strong bg-surface">
      {options.map((option) => (
        <button
          key={option.value}
          type="button"
          onClick={() => onChange(option.value)}
          className={cx(
            'bengu relative px-3 tracking-[0.1em] uppercase transition-colors duration-200',
            size === 'sm' ? 'h-6 text-[10.5px]' : 'h-7 text-[11.5px]',
            value === option.value ? 'text-page' : 'text-ink-3 hover:text-ink',
          )}
        >
          {value === option.value && (
            <motion.span
              layoutId={id}
              className="absolute inset-0 bg-ink"
              transition={{ type: 'spring', stiffness: 520, damping: 44 }}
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
    <div className="flex items-center gap-2 border-[1.5px] border-accent bg-accent-wash p-2 pl-4">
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
          <motion.div {...overlay} className="absolute inset-0 bg-[#0b0c0e]/55" onClick={onClose} />
          <motion.aside
            initial={{ x: 48, opacity: 0 }}
            animate={{ x: 0, opacity: 1 }}
            exit={{ x: 48, opacity: 0, transition: { duration: 0.18, ease: 'easeIn' } }}
            transition={spring}
            className="absolute top-0 right-0 bottom-0 flex max-w-full flex-col overflow-hidden border-l-[1.5px] border-ink bg-surface shadow-pop"
            style={{ width }}
            role="dialog"
            aria-modal="true"
          >
            <header className="flex items-start justify-between gap-4 border-b border-line px-6 py-4">
              <div className="min-w-0">
                <h2 className="truncate text-[17px]">{title}</h2>
                {subtitle && <div className="mt-0.5 text-[13px] text-ink-3">{subtitle}</div>}
              </div>
              <button
                onClick={onClose}
                className="-mr-2 grid size-8 place-items-center text-ink-3 transition-colors hover:bg-ink hover:text-page"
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
          <motion.div {...overlay} className="fixed inset-0 bg-[#0b0c0e]/55" onClick={onClose} />
          <motion.div
            initial={{ opacity: 0, y: 14 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 8, transition: { duration: 0.15 } }}
            transition={spring}
            className="relative w-full border-[1.5px] border-t-[6px] border-ink bg-surface shadow-pop"
            style={{ maxWidth: width }}
            role="dialog"
            aria-modal="true"
          >
            <header className="flex items-start justify-between gap-4 px-6 pt-5 pb-1">
              <div>
                <h2 className="text-[17px]">{title}</h2>
                {subtitle && <p className="mt-1 text-[13px] text-ink-3">{subtitle}</p>}
              </div>
              <button
                onClick={onClose}
                className="-mr-2 grid size-8 place-items-center text-ink-3 transition-colors hover:bg-ink hover:text-page"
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
        <div className="mb-4 grid size-12 place-items-center border-[1.5px] border-ink/70 text-ink-2">
          {icon}
        </div>
      )}
      <h4 className="text-[14px]">{title}</h4>
      {children && (
        <p className="mt-1.5 max-w-sm text-[13.5px] leading-relaxed text-ink-3">{children}</p>
      )}
      {action && <div className="mt-5">{action}</div>}
    </div>
  );
}

export function Spinner({ className }: { className?: string }) {
  return (
    <span
      role="status"
      aria-label="Loading"
      className={cx('inline-grid size-4 shrink-0 place-items-center text-ink-3', className)}
    >
      <span className="spin-lozenge" />
    </span>
  );
}

export function Kbd({ children }: { children: ReactNode }) {
  return (
    <kbd className="border border-line-strong bg-surface-2 px-1.5 py-0.5 font-mono text-[11px] text-ink-2">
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
      className={cx(
        'flex items-start gap-3 border border-l-[3px] px-4 py-3 text-[13px]',
        tones[tone],
      )}
    >
      {icon && <span className="mt-0.5 shrink-0">{icon}</span>}
      <div className="min-w-0 flex-1">
        {title && <div className="font-semibold text-ink">{title}</div>}
        <div className={cx(title ? 'mt-0.5' : '', 'opacity-90')}>{children}</div>
      </div>
      {action}
    </div>
  );
}
