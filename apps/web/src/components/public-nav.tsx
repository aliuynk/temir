import { ArrowRight, Menu, X } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { useEffect, useState, type ReactNode } from 'react';

import { storedAdminKey } from '../lib/api';
import { MODEL_SALES } from '../lib/features';
import { Link, navigate } from '../lib/router';
import { GithubMark, Logo } from './brand';
import { cx } from './ui';

export const GITHUB_URL = 'https://github.com/aliuynk/temir';

/** Where customers write for support, refunds and abuse reports. */
export const CONTACT_EMAIL = 'support@temir.ai';

const LINKS: { href: string; label: string; external?: boolean }[] = [
  { href: '/#how', label: 'How it works' },
  ...(MODEL_SALES ? [{ href: '/models', label: 'Models' }] : []),
  { href: '/verify', label: 'Verifier' },
  { href: '/#pricing', label: 'Pricing' },
];

/**
 * Whether the nav floats over a dark scene. Sections that are dark say so with
 * data-nav="dark"; the nav looks at what is under its own center line.
 */
function useOverDark(enabled: boolean) {
  const [dark, setDark] = useState(enabled);
  useEffect(() => {
    if (!enabled) return;
    let frame = 0;
    const check = () => {
      frame = 0;
      const stack = document.elementsFromPoint(window.innerWidth / 2, 34);
      setDark(stack.some((el) => el.closest('[data-nav="dark"]')));
    };
    const schedule = () => {
      if (!frame) frame = requestAnimationFrame(check);
    };
    check();
    window.addEventListener('scroll', schedule, { passive: true });
    window.addEventListener('resize', schedule);
    return () => {
      window.removeEventListener('scroll', schedule);
      window.removeEventListener('resize', schedule);
      if (frame) cancelAnimationFrame(frame);
    };
  }, [enabled]);
  return dark;
}

export function PublicNav({ overlay = false }: { overlay?: boolean; tone?: 'auto' | 'light' }) {
  const signedIn = typeof window !== 'undefined' && !!storedAdminKey();
  const dark = useOverDark(overlay);
  const [open, setOpen] = useState(false);
  const [scrolled, setScrolled] = useState(false);
  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 8);
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  const link = cx(
    'rounded-full px-3.5 py-1.5 text-[14px] font-medium transition-colors duration-200',
    dark
      ? 'text-white/70 hover:bg-white/10 hover:text-white'
      : 'text-ink-2 hover:bg-ink/[0.05] hover:text-ink',
  );

  return (
    <header
      className={cx(
        'z-40 w-full px-3 pt-3 sm:px-5',
        overlay ? 'fixed inset-x-0 top-0' : 'sticky top-0',
      )}
    >
      <div
        className={cx(
          'mx-auto flex h-[58px] max-w-[1180px] items-center justify-between rounded-full pr-2 pl-5 transition-[background,box-shadow,border-color] duration-500',
          dark
            ? 'glass-dark edge-light'
            : scrolled || !overlay
              ? 'glass border border-line shadow-[0_8px_30px_-16px_rgb(0_0_0/0.18)]'
              : 'border border-transparent',
        )}
      >
        <Link href="/" aria-label="Temir home" className="shrink-0">
          <Logo tone={dark ? 'light' : 'auto'} />
        </Link>
        <nav className="hidden items-center gap-0.5 md:flex">
          {LINKS.map((item) =>
            item.href.startsWith('/#') ? (
              <a key={item.href} href={item.href} className={link}>
                {item.label}
              </a>
            ) : (
              <Link key={item.href} href={item.href} className={link}>
                {item.label}
              </Link>
            ),
          )}
          <a
            href={GITHUB_URL}
            target="_blank"
            rel="noreferrer"
            className={cx(link, 'inline-flex items-center gap-1.5')}
          >
            <GithubMark className="size-3.5" /> GitHub
          </a>
        </nav>
        <div className="flex items-center gap-1.5">
          {signedIn ? (
            <NavCta dark={dark} onClick={() => navigate('/app')}>
              Dashboard
            </NavCta>
          ) : (
            <>
              <button
                onClick={() => navigate('/signin')}
                className={cx(link, 'hidden sm:inline-flex')}
              >
                Sign in
              </button>
              <NavCta dark={dark} onClick={() => navigate('/start')}>
                Start free
              </NavCta>
            </>
          )}
          <button
            className={cx(
              'grid size-10 place-items-center rounded-full md:hidden',
              dark ? 'text-white hover:bg-white/10' : 'text-ink hover:bg-ink/5',
            )}
            onClick={() => setOpen(true)}
            aria-label="Open menu"
          >
            <Menu className="size-5" />
          </button>
        </div>
      </div>
      <AnimatePresence>
        {open && (
          <motion.div
            className="fixed inset-0 z-50 md:hidden"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
          >
            <div
              className="absolute inset-0 bg-black/40 backdrop-blur-sm"
              onClick={() => setOpen(false)}
            />
            <motion.div
              initial={{ y: -16, opacity: 0, scale: 0.98 }}
              animate={{ y: 0, opacity: 1, scale: 1 }}
              exit={{ y: -10, opacity: 0 }}
              transition={{ type: 'spring', stiffness: 420, damping: 36 }}
              className="absolute inset-x-3 top-3 rounded-[28px] border border-line bg-surface p-3 shadow-pop"
            >
              <div className="flex items-center justify-between pr-1 pl-3">
                <Logo />
                <button
                  className="grid size-10 place-items-center rounded-full text-ink hover:bg-surface-2"
                  onClick={() => setOpen(false)}
                  aria-label="Close menu"
                >
                  <X className="size-5" />
                </button>
              </div>
              <nav className="mt-2 flex flex-col">
                {[
                  ...LINKS,
                  { href: '/demo', label: 'Live demo' },
                  { href: '/signin', label: 'Sign in' },
                ].map((item, i) => (
                  <motion.a
                    key={item.href}
                    href={item.href}
                    initial={{ opacity: 0, y: 8 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ delay: 0.04 * i }}
                    onClick={(e) => {
                      setOpen(false);
                      if (!item.href.startsWith('/#')) {
                        e.preventDefault();
                        navigate(item.href);
                      }
                    }}
                    className="flex items-center justify-between rounded-2xl px-4 py-3.5 text-[17px] font-medium text-ink hover:bg-surface-2"
                  >
                    {item.label}
                    <ArrowRight className="size-4 text-ink-3" />
                  </motion.a>
                ))}
              </nav>
              <button
                onClick={() => {
                  setOpen(false);
                  navigate('/start');
                }}
                className="mt-2 h-12 w-full rounded-full bg-ink text-[15px] font-medium text-page"
              >
                Start free
              </button>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </header>
  );
}

function NavCta({
  dark,
  onClick,
  children,
}: {
  dark: boolean;
  onClick: () => void;
  children: ReactNode;
}) {
  return (
    <button
      onClick={onClick}
      className={cx(
        'group inline-flex h-[42px] items-center gap-2 rounded-full pr-1.5 pl-4 text-[14px] font-medium transition-[background,transform] duration-300 active:scale-[0.97]',
        dark ? 'bg-white text-[#121211]' : 'bg-ink text-page',
      )}
    >
      {children}
      <span
        className={cx(
          'grid size-[30px] place-items-center rounded-full transition-transform duration-500 ease-[cubic-bezier(0.22,1,0.36,1)] group-hover:translate-x-0.5',
          dark ? 'bg-[#121211] text-white' : 'bg-page text-ink',
        )}
      >
        <ArrowRight className="size-3.5" />
      </span>
    </button>
  );
}

export function PublicFooter() {
  return (
    <footer data-nav="dark" className="relative overflow-hidden bg-iron text-white">
      <div className="mx-auto max-w-[1180px] px-5 pt-20 sm:px-8">
        <div className="grid grid-cols-2 gap-10 sm:grid-cols-5">
          <div className="col-span-2">
            <Logo tone="light" />
            <p className="mt-4 max-w-[320px] text-[14px] leading-relaxed text-white/50">
              Spend limits and signed receipts for AI agents. Open source, MIT, runs on your own
              Cloudflare account or ours.
            </p>
          </div>
          <FooterColumn
            title="Product"
            links={[
              ['/demo', 'Live demo'],
              ...(MODEL_SALES ? [['/models', 'Models and prices'] as [string, string]] : []),
              ['/verify', 'Verify a receipt'],
              ['/#pricing', 'Pricing'],
            ]}
          />
          <FooterColumn
            title="Open source"
            links={[
              [GITHUB_URL, 'GitHub · MIT'],
              [`${GITHUB_URL}/blob/main/docs/receipt-spec.md`, 'Receipt format'],
              ['https://www.npmjs.com/package/temir-receipt', 'temir-receipt on npm'],
              [`${GITHUB_URL}#self-host-in-five-minutes`, 'Self-host'],
            ]}
          />
          <FooterColumn
            title="Company"
            links={[
              [`mailto:${CONTACT_EMAIL}`, 'Contact'],
              ['/terms', 'Terms'],
              ['/privacy', 'Privacy'],
              ['/refunds', 'Refunds'],
              ['/acceptable-use', 'Acceptable use'],
            ]}
          />
        </div>
      </div>
      <div
        aria-hidden
        className="pointer-events-none mt-16 overflow-hidden px-3 text-center leading-[0.72] font-semibold tracking-[-0.07em] select-none"
      >
        <span className="block bg-[linear-gradient(180deg,rgb(255_255_255/0.14),rgb(255_255_255/0.02)_80%)] bg-clip-text text-[34vw] text-transparent">
          temir
        </span>
      </div>
      <div className="absolute inset-x-0 bottom-0 mx-auto flex max-w-[1180px] flex-wrap justify-between gap-3 px-5 pb-6 font-mono text-[11px] tracking-[0.08em] text-white/35 uppercase sm:px-8">
        <span>© {new Date().getUTCFullYear()} Temir</span>
        <span>Every call, signed.</span>
      </div>
    </footer>
  );
}

function FooterColumn({ title, links }: { title: string; links: [string, string][] }) {
  return (
    <div>
      <div className="eyebrow text-white/40">{title}</div>
      <ul className="mt-4 space-y-2.5 text-[14px]">
        {links.map(([href, label]) => (
          <li key={href}>
            {href.startsWith('mailto:') ? (
              <a href={href} className="text-white/70 transition-colors hover:text-white">
                {label}
              </a>
            ) : /^https?:/.test(href) ? (
              <a
                href={href}
                target="_blank"
                rel="noreferrer"
                className="text-white/70 transition-colors hover:text-white"
              >
                {label}
              </a>
            ) : href.startsWith('/#') ? (
              <a href={href} className="text-white/70 transition-colors hover:text-white">
                {label}
              </a>
            ) : (
              <Link href={href} className="text-white/70 transition-colors hover:text-white">
                {label}
              </Link>
            )}
          </li>
        ))}
      </ul>
    </div>
  );
}

export function PublicPage({ children, wide }: { children: ReactNode; wide?: boolean }) {
  return (
    <div className="flex min-h-dvh flex-col bg-page">
      <PublicNav />
      <motion.main
        initial={{ opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.6, ease: [0.22, 1, 0.36, 1] }}
        className={cx(
          'mx-auto w-full flex-1 px-5 pt-10 pb-24 sm:px-8',
          wide ? 'max-w-[1200px]' : 'max-w-[980px]',
        )}
      >
        {children}
      </motion.main>
      <PublicFooter />
    </div>
  );
}
