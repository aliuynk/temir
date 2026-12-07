import {
  BookOpen,
  Bot,
  Cable,
  CreditCard,
  Gauge,
  LogOut,
  Menu,
  Monitor,
  Moon,
  ReceiptText,
  Settings,
  Sparkles,
  Sun,
  Waypoints,
  X,
} from 'lucide-react';
import { createContext, useContext, useState, type ReactNode } from 'react';

import { Logo } from '../../components/brand';
import { Badge, Button, cx } from '../../components/ui';
import { storeAdminKey } from '../../lib/api';
import { Link, navigate, useLocation } from '../../lib/router';
import { useSource } from '../../lib/source';
import { useTheme, type ThemeChoice } from '../../lib/theme';

const BaseContext = createContext('/app');
export const useBase = () => useContext(BaseContext);

const NAV = [
  { href: '', label: 'Overview', icon: Gauge },
  { href: '/agents', label: 'Agents', icon: Bot },
  { href: '/receipts', label: 'Receipts', icon: ReceiptText },
  { href: '/models', label: 'Models', icon: Sparkles },
  { href: '/providers', label: 'Providers', icon: Waypoints },
  { href: '/connect', label: 'Connect', icon: Cable },
  { href: '/billing', label: 'Billing', icon: CreditCard },
  { href: '/settings', label: 'Settings', icon: Settings },
];

function ThemeSwitch() {
  const [theme, setTheme] = useTheme();
  const options: { value: ThemeChoice; icon: typeof Sun; label: string }[] = [
    { value: 'light', icon: Sun, label: 'Light' },
    { value: 'system', icon: Monitor, label: 'System' },
    { value: 'dark', icon: Moon, label: 'Dark' },
  ];
  return (
    <div className="flex rounded-lg border border-line bg-surface p-0.5">
      {options.map(({ value, icon: Icon, label }) => (
        <button
          key={value}
          onClick={() => setTheme(value)}
          aria-label={`${label} theme`}
          className={cx(
            'grid h-6 w-7 place-items-center rounded-md transition-colors',
            theme === value ? 'bg-surface-3 text-ink' : 'text-ink-3 hover:text-ink',
          )}
        >
          <Icon className="size-3.5" />
        </button>
      ))}
    </div>
  );
}

function Sidebar({ base, onNavigate }: { base: string; onNavigate?: () => void }) {
  const { path } = useLocation();
  const source = useSource();
  return (
    <div className="flex h-full flex-col gap-6 px-3 py-4">
      <div className="flex items-center justify-between px-2">
        <Link href="/" onClick={onNavigate}>
          <Logo />
        </Link>
        {source.mode === 'demo' && <Badge tone="accent">Demo</Badge>}
      </div>
      <nav className="flex flex-col gap-0.5">
        {NAV.map(({ href, label, icon: Icon }) => {
          const full = `${base}${href}`;
          const active = href === '' ? path === base : path.startsWith(full);
          return (
            <Link
              key={label}
              href={full}
              onClick={onNavigate}
              className={cx(
                'flex h-9 items-center gap-2.5 rounded-[10px] px-2.5 text-sm font-medium transition-colors',
                active
                  ? 'bg-surface text-ink shadow-[0_1px_2px_rgba(0,0,0,0.05)] ring-1 ring-line'
                  : 'text-ink-2 hover:bg-surface-2 hover:text-ink',
              )}
            >
              <Icon className={cx('size-4', active ? 'text-accent' : 'text-ink-3')} />
              {label}
            </Link>
          );
        })}
      </nav>
      <div className="mt-auto space-y-3">
        {source.mode === 'demo' ? (
          <div className="rounded-xl border border-line bg-surface p-3">
            <p className="text-[13px] font-semibold">This is a live demo</p>
            <p className="mt-1 text-xs text-ink-3">
              Traffic is simulated in your browser. Receipts are really signed and verify.
            </p>
            <Button
              variant="primary"
              size="sm"
              className="mt-3 w-full"
              onClick={() => navigate('/start')}
            >
              Create your workspace
            </Button>
          </div>
        ) : null}
        <div className="flex items-center gap-2 px-1">
          <ThemeSwitch />
          <a
            href="https://github.com/aliuynk/temir"
            target="_blank"
            rel="noreferrer"
            className="grid size-8 place-items-center rounded-lg text-ink-3 hover:bg-surface-2 hover:text-ink"
            aria-label="Docs on GitHub"
          >
            <BookOpen className="size-4" />
          </a>
          {source.mode === 'live' && (
            <button
              onClick={() => {
                storeAdminKey(null);
                navigate('/signin');
              }}
              className="grid size-8 place-items-center rounded-lg text-ink-3 hover:bg-surface-2 hover:text-ink"
              aria-label="Sign out"
            >
              <LogOut className="size-4" />
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

export function Shell({ base, children }: { base: string; children: ReactNode }) {
  const [open, setOpen] = useState(false);
  return (
    <BaseContext.Provider value={base}>
      <div className="min-h-dvh bg-page">
        <aside className="fixed inset-y-0 left-0 hidden w-[232px] border-r border-line bg-page lg:block">
          <Sidebar base={base} />
        </aside>
        <div className="sticky top-0 z-30 flex h-14 items-center justify-between border-b border-line bg-page/90 px-4 backdrop-blur lg:hidden">
          <Logo />
          <button
            onClick={() => setOpen(true)}
            className="rounded-lg p-2 text-ink-2 hover:bg-surface-2"
            aria-label="Open menu"
          >
            <Menu className="size-5" />
          </button>
        </div>
        {open && (
          <div className="fixed inset-0 z-40 lg:hidden">
            <div className="absolute inset-0 bg-black/30" onClick={() => setOpen(false)} />
            <div className="absolute inset-y-0 left-0 w-[260px] border-r border-line bg-page">
              <button
                onClick={() => setOpen(false)}
                className="absolute top-4 right-3 rounded-lg p-1.5 text-ink-3"
                aria-label="Close menu"
              >
                <X className="size-4" />
              </button>
              <Sidebar base={base} onNavigate={() => setOpen(false)} />
            </div>
          </div>
        )}
        <main className="lg:pl-[232px]">
          <div className="mx-auto max-w-[1320px] px-4 py-6 sm:px-6 lg:px-8 lg:py-8">{children}</div>
        </main>
      </div>
    </BaseContext.Provider>
  );
}

export function PageHeader({
  title,
  subtitle,
  actions,
}: {
  title: ReactNode;
  subtitle?: ReactNode;
  actions?: ReactNode;
}) {
  return (
    <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
      <div>
        <h1 className="text-[26px] font-semibold tracking-[-0.025em]">{title}</h1>
        {subtitle && <p className="mt-1 text-sm text-ink-3">{subtitle}</p>}
      </div>
      {actions && <div className="flex items-center gap-2">{actions}</div>}
    </div>
  );
}
