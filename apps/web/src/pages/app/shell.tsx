import {
  ArrowRight,
  BadgeCheck,
  BookOpen,
  Bot,
  Cable,
  CornerDownLeft,
  CreditCard,
  Gauge,
  LogOut,
  Menu,
  Monitor,
  Moon,
  Plus,
  ReceiptText,
  Search,
  Settings,
  Sparkles,
  Sun,
  Waypoints,
  X,
  type LucideIcon,
} from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import {
  createContext,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { createPortal } from 'react-dom';

import { Logo } from '../../components/brand';
import { EASE } from '../../components/motion';
import { cx } from '../../components/ui';
import { storeAdminKey } from '../../lib/api';
import { MODEL_SALES } from '../../lib/features';
import { Link, navigate, useLocation } from '../../lib/router';
import { useAsync, useSource } from '../../lib/source';
import { useTheme, type ThemeChoice } from '../../lib/theme';

const BaseContext = createContext('/app');
export const useBase = () => useContext(BaseContext);

interface NavItem {
  href: string;
  label: string;
  icon: LucideIcon;
  hint: string;
}

const GROUPS: { label: string; items: NavItem[] }[] = [
  {
    label: 'Watch',
    items: [
      { href: '', label: 'Overview', icon: Gauge, hint: 'Spend, budgets and live receipts' },
      { href: '/receipts', label: 'Receipts', icon: ReceiptText, hint: 'Every call, signed' },
    ],
  },
  {
    label: 'Control',
    items: [
      { href: '/agents', label: 'Agents', icon: Bot, hint: 'Budgets, keys and tools' },
      { href: '/providers', label: 'Providers', icon: Waypoints, hint: 'Upstreams and failover' },
      ...(MODEL_SALES
        ? [{ href: '/models', label: 'Models', icon: Sparkles, hint: 'Models Temir sells' }]
        : []),
    ],
  },
  {
    label: 'Workspace',
    items: [
      { href: '/connect', label: 'Connect', icon: Cable, hint: 'Snippets for your agents' },
      ...(MODEL_SALES
        ? [{ href: '/billing', label: 'Billing', icon: CreditCard, hint: 'Credit and top-ups' }]
        : []),
      { href: '/settings', label: 'Settings', icon: Settings, hint: 'Name, alerts, retention' },
    ],
  },
];

const PaletteContext = createContext<() => void>(() => {});

function ThemeSwitch() {
  const [theme, setTheme] = useTheme();
  const options: { value: ThemeChoice; icon: typeof Sun; label: string }[] = [
    { value: 'light', icon: Sun, label: 'Light' },
    { value: 'system', icon: Monitor, label: 'System' },
    { value: 'dark', icon: Moon, label: 'Dark' },
  ];
  return (
    <div className="flex rounded-full border border-line bg-surface p-0.5">
      {options.map(({ value, icon: Icon, label }) => (
        <button
          key={value}
          onClick={() => setTheme(value)}
          aria-label={`${label} theme`}
          className={cx(
            'relative grid h-7 w-8 place-items-center rounded-full transition-colors',
            theme === value ? 'text-ink' : 'text-ink-3 hover:text-ink',
          )}
        >
          {theme === value && (
            <motion.span
              layoutId="theme-pill"
              className="absolute inset-0 rounded-full bg-surface-3"
              transition={{ type: 'spring', stiffness: 500, damping: 38 }}
            />
          )}
          <Icon className="relative size-3.5" />
        </button>
      ))}
    </div>
  );
}

function WorkspaceChip() {
  const source = useSource();
  const { data } = useAsync(() => source.workspace(), [source]);
  const name = data?.name || (source.mode === 'demo' ? 'Acme Support' : 'Workspace');
  return (
    <div className="flex items-center gap-2.5 rounded-2xl px-2 py-1.5">
      <span className="grid size-8 shrink-0 place-items-center rounded-xl bg-[linear-gradient(135deg,#ffb057,#ff6a2c_55%,#f0391d)] text-[13px] font-semibold text-white shadow-[inset_0_1px_0_rgb(255_255_255/0.3)]">
        {name.slice(0, 1).toUpperCase()}
      </span>
      <div className="min-w-0 flex-1">
        <div className="truncate text-[13.5px] font-semibold tracking-[-0.01em]">{name}</div>
        <div className="truncate font-mono text-[10.5px] text-ink-3">{source.workspaceId}</div>
      </div>
    </div>
  );
}

function Sidebar({ base, onNavigate }: { base: string; onNavigate?: () => void }) {
  const { path } = useLocation();
  const source = useSource();
  const openPalette = useContext(PaletteContext);
  return (
    <div className="flex h-full flex-col px-3 py-4">
      <div className="flex items-center justify-between px-2 pb-4">
        <Link href="/" onClick={onNavigate} aria-label="Temir home">
          <Logo />
        </Link>
      </div>
      <WorkspaceChip />
      <button
        onClick={() => {
          onNavigate?.();
          openPalette();
        }}
        className="mt-3 flex h-9 items-center gap-2 rounded-full border border-line bg-surface px-3 text-[13px] text-ink-3 shadow-[0_1px_2px_rgb(0_0_0/0.03)] transition-colors hover:border-line-strong hover:text-ink-2"
      >
        <Search className="size-3.5" />
        <span className="flex-1 text-left">Search or jump to…</span>
        <kbd className="rounded-md border border-line bg-surface-2 px-1.5 font-mono text-[10.5px]">
          ⌘K
        </kbd>
      </button>
      <nav className="mt-5 flex flex-col gap-5">
        {GROUPS.map((group) => (
          <div key={group.label}>
            <div className="eyebrow px-2.5 pb-1.5 !text-[10px] text-ink-3">{group.label}</div>
            <div className="flex flex-col gap-0.5">
              {group.items.map(({ href, label, icon: Icon }) => {
                const full = `${base}${href}`;
                const active = href === '' ? path === base : path.startsWith(full);
                return (
                  <Link
                    key={label}
                    href={full}
                    onClick={onNavigate}
                    className={cx(
                      'relative flex h-9 items-center gap-2.5 rounded-xl px-2.5 text-[14px] font-medium transition-colors duration-200',
                      active ? 'text-ink' : 'text-ink-2 hover:bg-ink/[0.04] hover:text-ink',
                    )}
                  >
                    {active && (
                      <motion.span
                        layoutId={`nav-active-${onNavigate ? 'm' : 'd'}`}
                        className="absolute inset-0 rounded-xl bg-surface shadow-[0_1px_3px_rgb(0_0_0/0.06)] ring-1 ring-line"
                        transition={{ type: 'spring', stiffness: 520, damping: 42 }}
                      />
                    )}
                    <Icon
                      className={cx(
                        'relative size-4 transition-colors',
                        active ? 'text-accent' : 'text-ink-3',
                      )}
                    />
                    <span className="relative">{label}</span>
                  </Link>
                );
              })}
            </div>
          </div>
        ))}
      </nav>
      <div className="mt-auto space-y-3 pt-6">
        {source.mode === 'demo' ? (
          <div className="relative overflow-hidden rounded-[20px] bg-iron p-4 text-white ring-1 ring-white/[0.07]">
            <div
              aria-hidden
              className="pointer-events-none absolute -right-10 -bottom-14 size-40 rounded-full bg-[radial-gradient(closest-side,rgb(255_96_32/0.5),transparent)]"
            />
            <p className="relative text-[13.5px] font-semibold">This is a live demo</p>
            <p className="relative mt-1 text-[12px] leading-relaxed text-white/55">
              Traffic is simulated in your browser. Every receipt is really signed and verifies.
            </p>
            <button
              onClick={() => navigate('/start')}
              className="group relative mt-3.5 flex h-9 w-full items-center justify-between rounded-full bg-white pr-1 pl-3.5 text-[13px] font-medium text-[#121211]"
            >
              Create your workspace
              <span className="grid size-7 place-items-center rounded-full bg-[#121211] text-white transition-transform duration-300 group-hover:translate-x-0.5">
                <ArrowRight className="size-3.5" />
              </span>
            </button>
          </div>
        ) : null}
        <div className="flex items-center gap-1.5 px-1">
          <ThemeSwitch />
          <a
            href="https://github.com/aliuynk/temir"
            target="_blank"
            rel="noreferrer"
            className="grid size-8 place-items-center rounded-full text-ink-3 transition-colors hover:bg-surface-2 hover:text-ink"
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
              className="grid size-8 place-items-center rounded-full text-ink-3 transition-colors hover:bg-surface-2 hover:text-ink"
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

/* ---------------------------------------------------------------- palette */

interface Command {
  id: string;
  label: string;
  hint?: string;
  group: 'Go to' | 'Actions';
  icon: LucideIcon;
  run: () => void;
}

function CommandPalette({
  open,
  onClose,
  base,
}: {
  open: boolean;
  onClose: () => void;
  base: string;
}) {
  const source = useSource();
  const [, setTheme] = useTheme();
  const [query, setQuery] = useState('');
  const [index, setIndex] = useState(0);
  const listRef = useRef<HTMLDivElement>(null);

  const commands = useMemo<Command[]>(() => {
    const pages: Command[] = GROUPS.flatMap((g) => g.items).map((item) => ({
      id: `go${item.href || '/'}`,
      label: item.label,
      hint: item.hint,
      group: 'Go to',
      icon: item.icon,
      run: () => navigate(`${base}${item.href}`),
    }));
    const actions: Command[] = [
      {
        id: 'new-agent',
        label: 'New agent',
        hint: 'With its own budget and key',
        group: 'Actions',
        icon: Plus,
        run: () => navigate(`${base}/agents?new=1`),
      },
      {
        id: 'new-provider',
        label: 'Add a provider',
        hint: 'OpenAI, Anthropic, MCP or HTTP',
        group: 'Actions',
        icon: Waypoints,
        run: () => navigate(`${base}/providers?new=1`),
      },
      ...(MODEL_SALES
        ? [
            {
              id: 'credit',
              label: 'Add credit',
              hint: 'For Temir models',
              group: 'Actions' as const,
              icon: CreditCard,
              run: () => navigate(`${base}/billing`),
            },
          ]
        : []),
      {
        id: 'blocked',
        label: 'Show blocked calls',
        hint: 'Receipts with a deny decision',
        group: 'Actions',
        icon: ReceiptText,
        run: () => navigate(`${base}/receipts?decision=deny`),
      },
      {
        id: 'verify',
        label: 'Verify a receipt',
        hint: 'Open the public verifier',
        group: 'Actions',
        icon: BadgeCheck,
        run: () => navigate('/verify'),
      },
      {
        id: 'light',
        label: 'Light theme',
        group: 'Actions',
        icon: Sun,
        run: () => setTheme('light'),
      },
      {
        id: 'dark',
        label: 'Dark theme',
        group: 'Actions',
        icon: Moon,
        run: () => setTheme('dark'),
      },
    ];
    if (source.mode === 'live')
      actions.push({
        id: 'signout',
        label: 'Sign out',
        group: 'Actions',
        icon: LogOut,
        run: () => {
          storeAdminKey(null);
          navigate('/signin');
        },
      });
    return [...pages, ...actions];
  }, [base, source.mode, setTheme]);

  const q = query.trim().toLowerCase();
  const results = q
    ? commands.filter((c) => `${c.label} ${c.hint ?? ''}`.toLowerCase().includes(q))
    : commands;

  useEffect(() => {
    if (open) {
      setQuery('');
      setIndex(0);
    }
  }, [open]);
  useEffect(() => setIndex(0), [query]);
  useEffect(() => {
    listRef.current?.querySelector(`[data-index="${index}"]`)?.scrollIntoView({ block: 'nearest' });
  }, [index]);

  const run = (command: Command | undefined) => {
    if (!command) return;
    onClose();
    command.run();
  };

  return createPortal(
    <AnimatePresence>
      {open && (
        <div className="fixed inset-0 z-[60] flex items-start justify-center px-4 pt-[14vh]">
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="absolute inset-0 bg-black/30 backdrop-blur-[3px]"
            onClick={onClose}
          />
          <motion.div
            initial={{ opacity: 0, y: -12, scale: 0.97 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -8, scale: 0.98, transition: { duration: 0.12 } }}
            transition={{ type: 'spring', stiffness: 520, damping: 40 }}
            className="relative w-full max-w-[580px] overflow-hidden rounded-[24px] border border-line bg-surface shadow-pop"
            role="dialog"
            aria-modal="true"
            aria-label="Command palette"
          >
            <div className="flex items-center gap-3 border-b border-line px-5">
              <Search className="size-4 text-ink-3" />
              <input
                autoFocus
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'ArrowDown') {
                    e.preventDefault();
                    setIndex((i) => Math.min(results.length - 1, i + 1));
                  } else if (e.key === 'ArrowUp') {
                    e.preventDefault();
                    setIndex((i) => Math.max(0, i - 1));
                  } else if (e.key === 'Enter') {
                    e.preventDefault();
                    run(results[index]);
                  } else if (e.key === 'Escape') onClose();
                }}
                placeholder="Search pages and actions…"
                className="h-14 flex-1 bg-transparent text-[15px] text-ink outline-none placeholder:text-ink-3"
              />
              <kbd className="rounded-md border border-line bg-surface-2 px-1.5 py-0.5 font-mono text-[10.5px] text-ink-3">
                esc
              </kbd>
            </div>
            <div ref={listRef} className="max-h-[52vh] overflow-y-auto p-2">
              {results.length === 0 && (
                <p className="px-3 py-8 text-center text-[13px] text-ink-3">
                  Nothing matches “{query}”.
                </p>
              )}
              {(['Go to', 'Actions'] as const).map((group) => {
                const items = results.filter((c) => c.group === group);
                if (!items.length) return null;
                return (
                  <div key={group} className="pb-1">
                    <div className="eyebrow px-3 pt-2 pb-1.5 !text-[10px] text-ink-3">{group}</div>
                    {items.map((command) => {
                      const i = results.indexOf(command);
                      const active = i === index;
                      return (
                        <button
                          key={command.id}
                          data-index={i}
                          onMouseMove={() => setIndex(i)}
                          onClick={() => run(command)}
                          className={cx(
                            'relative flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left',
                            active ? 'text-ink' : 'text-ink-2',
                          )}
                        >
                          {active && (
                            <motion.span
                              layoutId="palette-active"
                              className="absolute inset-0 rounded-xl bg-surface-2"
                              transition={{ type: 'spring', stiffness: 700, damping: 45 }}
                            />
                          )}
                          <span className="relative grid size-8 place-items-center rounded-lg bg-surface ring-1 ring-line">
                            <command.icon className="size-4 text-ink-2" />
                          </span>
                          <span className="relative min-w-0 flex-1">
                            <span className="block text-[14px] font-medium">{command.label}</span>
                            {command.hint && (
                              <span className="block truncate text-[12px] text-ink-3">
                                {command.hint}
                              </span>
                            )}
                          </span>
                          {active && <CornerDownLeft className="relative size-3.5 text-ink-3" />}
                        </button>
                      );
                    })}
                  </div>
                );
              })}
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>,
    document.body,
  );
}

/* ------------------------------------------------------------------ shell */

export function Shell({ base, children }: { base: string; children: ReactNode }) {
  const [open, setOpen] = useState(false);
  const [palette, setPalette] = useState(false);
  const { path } = useLocation();

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setPalette((v) => !v);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  return (
    <BaseContext.Provider value={base}>
      <PaletteContext.Provider value={() => setPalette(true)}>
        <div className="min-h-dvh bg-page">
          <aside className="fixed inset-y-0 left-0 hidden w-[256px] border-r border-line bg-page lg:block">
            <Sidebar base={base} />
          </aside>
          <div className="glass sticky top-0 z-30 flex h-14 items-center justify-between border-b border-line px-4 lg:hidden">
            <Logo />
            <div className="flex items-center gap-1">
              <button
                onClick={() => setPalette(true)}
                className="grid size-10 place-items-center rounded-full text-ink-2 hover:bg-surface-2"
                aria-label="Search"
              >
                <Search className="size-[18px]" />
              </button>
              <button
                onClick={() => setOpen(true)}
                className="grid size-10 place-items-center rounded-full text-ink-2 hover:bg-surface-2"
                aria-label="Open menu"
              >
                <Menu className="size-5" />
              </button>
            </div>
          </div>
          <AnimatePresence>
            {open && (
              <div className="fixed inset-0 z-40 lg:hidden">
                <motion.div
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  exit={{ opacity: 0 }}
                  className="absolute inset-0 bg-black/30 backdrop-blur-[2px]"
                  onClick={() => setOpen(false)}
                />
                <motion.div
                  initial={{ x: -280 }}
                  animate={{ x: 0 }}
                  exit={{ x: -280 }}
                  transition={{ type: 'spring', stiffness: 420, damping: 40 }}
                  className="absolute inset-y-0 left-0 w-[272px] border-r border-line bg-page"
                >
                  <button
                    onClick={() => setOpen(false)}
                    className="absolute top-4 right-3 z-10 grid size-8 place-items-center rounded-full text-ink-3 hover:bg-surface-2"
                    aria-label="Close menu"
                  >
                    <X className="size-4" />
                  </button>
                  <Sidebar base={base} onNavigate={() => setOpen(false)} />
                </motion.div>
              </div>
            )}
          </AnimatePresence>
          <main className="lg:pl-[256px]">
            <motion.div
              key={path}
              initial={{ opacity: 0, y: 10, filter: 'blur(4px)' }}
              animate={{ opacity: 1, y: 0, filter: 'blur(0px)' }}
              transition={{ duration: 0.45, ease: EASE }}
              className="mx-auto max-w-[1320px] px-4 py-6 sm:px-6 lg:px-10 lg:py-9"
            >
              {children}
            </motion.div>
          </main>
          <CommandPalette open={palette} onClose={() => setPalette(false)} base={base} />
        </div>
      </PaletteContext.Provider>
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
    <div className="mb-7 flex flex-wrap items-end justify-between gap-4">
      <div className="min-w-0">
        <h1 className="text-[30px] leading-[1.1] font-semibold tracking-[-0.04em] sm:text-[34px]">
          {title}
        </h1>
        {subtitle && <div className="mt-1.5 text-[14px] text-ink-3">{subtitle}</div>}
      </div>
      {actions && <div className="flex items-center gap-2">{actions}</div>}
    </div>
  );
}
