import { ArrowRight, Menu, X } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { useEffect, useState, type ReactNode } from 'react';

import { storedAdminKey } from '../lib/api';
import { MODEL_SALES } from '../lib/features';
import { Link, navigate } from '../lib/router';
import { Divider, GithubMark, Inscription, Logo } from './brand';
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
 * Whether the nav sits over iron. Sections say what they are with data-nav="dark" (or
 * "light" for a stone layer inside an iron scene); the nav reads the topmost one under it.
 */
function useOverDark(enabled: boolean) {
  const [dark, setDark] = useState(enabled);
  useEffect(() => {
    if (!enabled) return;
    let frame = 0;
    const check = () => {
      frame = 0;
      const stack = document.elementsFromPoint(window.innerWidth / 2, 34);
      const top = stack.map((el) => el.closest('[data-nav]')).find(Boolean);
      setDark(top?.getAttribute('data-nav') === 'dark');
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

  const link = cx(
    'bengu inline-flex items-center gap-1.5 py-2 text-[12px] tracking-[0.14em] uppercase transition-colors duration-150',
    dark ? 'text-[#ece7dd]/65 hover:text-[#ece7dd]' : 'text-ink-2 hover:text-ink',
  );
  const items: { href: string; label: ReactNode; external?: boolean }[] = [
    ...LINKS,
    {
      href: GITHUB_URL,
      external: true,
      label: (
        <>
          <GithubMark className="size-3.5" /> GitHub
        </>
      ),
    },
  ];

  return (
    <header
      className={cx(
        'z-40 w-full border-b-[1.5px] transition-[background,border-color] duration-300',
        overlay ? 'fixed inset-x-0 top-0' : 'sticky top-0',
        dark ? 'border-[#ece7dd]/18 bg-iron' : 'border-ink bg-page',
      )}
    >
      <div className="mx-auto flex h-[60px] max-w-[1280px] items-center justify-between pr-3 pl-5 sm:pr-5 sm:pl-8">
        <Link href="/" aria-label="Temir home" className="flex shrink-0 items-center gap-4">
          <Logo tone={dark ? 'light' : 'auto'} />
          <Inscription
            className={cx(
              'hidden text-[15px] lg:inline',
              dark ? 'text-[#ece7dd]/35' : 'text-ink-3/80',
            )}
          />
        </Link>
        <nav className="hidden items-center gap-4 md:flex" aria-label="Main">
          {items.map((item, i) => (
            <span key={item.href} className="flex items-center gap-4">
              {i > 0 && (
                <Divider
                  className={cx('text-[13px]', dark ? 'text-[#ece7dd]/28' : 'text-ink/30')}
                />
              )}
              {item.external ? (
                <a href={item.href} target="_blank" rel="noreferrer" className={link}>
                  {item.label}
                </a>
              ) : item.href.startsWith('/#') ? (
                <a href={item.href} className={link}>
                  {item.label}
                </a>
              ) : (
                <Link href={item.href} className={link}>
                  {item.label}
                </Link>
              )}
            </span>
          ))}
        </nav>
        <div className="flex items-center gap-4">
          {signedIn ? (
            <NavCta dark={dark} onClick={() => navigate('/app')}>
              Dashboard
            </NavCta>
          ) : (
            <>
              <button onClick={() => navigate('/signin')} className={cx(link, 'max-sm:hidden')}>
                Sign in
              </button>
              <NavCta dark={dark} onClick={() => navigate('/start')}>
                Start free
              </NavCta>
            </>
          )}
          <button
            className={cx(
              'grid size-10 place-items-center md:hidden',
              dark ? 'text-[#ece7dd]' : 'text-ink',
            )}
            onClick={() => setOpen(true)}
            aria-label="Open menu"
          >
            <Menu className="size-5" strokeWidth={2.2} strokeLinecap="square" />
          </button>
        </div>
      </div>
      <AnimatePresence>
        {open && (
          <motion.div
            className="fixed inset-0 z-50 flex flex-col bg-iron text-[#ece7dd] md:hidden"
            initial={{ clipPath: 'inset(0 0 100% 0)' }}
            animate={{ clipPath: 'inset(0 0 0% 0)' }}
            exit={{ clipPath: 'inset(0 0 100% 0)' }}
            transition={{ duration: 0.38, ease: [0.22, 1, 0.36, 1] }}
          >
            <div className="flex h-[60px] shrink-0 items-center justify-between border-b-[1.5px] border-[#ece7dd]/18 pr-3 pl-5">
              <Logo tone="light" />
              <button
                className="grid size-10 place-items-center"
                onClick={() => setOpen(false)}
                aria-label="Close menu"
              >
                <X className="size-5" strokeWidth={2.2} strokeLinecap="square" />
              </button>
            </div>
            <nav className="flex flex-1 flex-col overflow-y-auto px-5 pt-3">
              {[
                ...LINKS,
                { href: '/demo', label: 'Live demo' },
                { href: '/signin', label: 'Sign in' },
              ].map((item, i) => (
                <motion.a
                  key={item.href}
                  href={item.href}
                  initial={{ opacity: 0, y: 10 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ delay: 0.12 + 0.045 * i }}
                  onClick={(e) => {
                    setOpen(false);
                    if (!item.href.startsWith('/#')) {
                      e.preventDefault();
                      navigate(item.href);
                    }
                  }}
                  className="flex items-baseline gap-4 border-b border-[#ece7dd]/12 py-4"
                >
                  <span className="num font-mono text-[11px] text-[#ece7dd]/40">
                    {String(i + 1).padStart(2, '0')}
                  </span>
                  <span className="display text-[30px]">{item.label}</span>
                </motion.a>
              ))}
            </nav>
            <div className="shrink-0 p-5">
              <Inscription full className="mb-5 block text-left text-[20px] text-[#ece7dd]/35" />
              <button
                onClick={() => {
                  setOpen(false);
                  navigate('/start');
                }}
                className="bengu flex h-14 w-full items-center justify-between bg-heat-bright px-5 text-[15px] tracking-[0.12em] text-iron uppercase"
              >
                Start free
                <ArrowRight className="size-5" strokeWidth={2.2} strokeLinecap="square" />
              </button>
            </div>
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
        'bengu group inline-flex h-[38px] items-center gap-2.5 px-4 text-[12px] tracking-[0.14em] uppercase transition-colors duration-150',
        dark
          ? 'bg-[#ece7dd] text-iron hover:bg-heat-bright'
          : 'bg-ink text-page hover:bg-accent hover:text-white',
      )}
    >
      {children}
      <ArrowRight
        className="size-3.5 transition-transform duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] group-hover:translate-x-1"
        strokeWidth={2.4}
        strokeLinecap="square"
      />
    </button>
  );
}

export function PublicFooter() {
  return (
    <footer data-nav="dark" className="relative overflow-hidden bg-iron text-[#ece7dd]">
      <div className="mx-auto max-w-[1280px] px-5 pt-20 sm:px-8">
        <div className="grid grid-cols-2 gap-10 sm:grid-cols-5">
          <div className="col-span-2">
            <Inscription full className="block text-left text-[30px] leading-none text-[#ece7dd]" />
            <p className="eyebrow mt-4 flex items-center gap-2.5 text-[#ece7dd]/45">
              Temir kapıg <Divider className="text-[11px] text-heat-bright" /> the Iron Gate
            </p>
            <p className="mt-5 max-w-[330px] text-[14px] leading-relaxed text-[#ece7dd]/55">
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
        className="bengu pointer-events-none mt-16 flex items-baseline justify-center px-3 text-[24.5vw] leading-[0.76] font-bold tracking-[0.02em] whitespace-nowrap text-[#1d2125] uppercase select-none"
      >
        Temir
        <span className="lozenge ml-[0.12em] !h-[0.2em] !w-[0.2em] -translate-y-[0.03em] text-heat-bright" />
      </div>
      <div className="relative mx-auto flex max-w-[1280px] flex-wrap justify-between gap-3 border-t border-[#ece7dd]/12 px-5 py-5 font-mono text-[11px] tracking-[0.08em] text-[#ece7dd]/40 uppercase sm:px-8">
        <span>© {new Date().getUTCFullYear()} Temir</span>
        <span>Spend stops here</span>
      </div>
    </footer>
  );
}

function FooterColumn({ title, links }: { title: string; links: [string, string][] }) {
  return (
    <div>
      <div className="eyebrow text-[#ece7dd]/40">{title}</div>
      <ul className="mt-4 space-y-2.5 text-[14px]">
        {links.map(([href, label]) => (
          <li key={href}>
            {href.startsWith('mailto:') ? (
              <a href={href} className="text-[#ece7dd]/70 transition-colors hover:text-heat-bright">
                {label}
              </a>
            ) : /^https?:/.test(href) ? (
              <a
                href={href}
                target="_blank"
                rel="noreferrer"
                className="text-[#ece7dd]/70 transition-colors hover:text-heat-bright"
              >
                {label}
              </a>
            ) : href.startsWith('/#') ? (
              <a href={href} className="text-[#ece7dd]/70 transition-colors hover:text-heat-bright">
                {label}
              </a>
            ) : (
              <Link
                href={href}
                className="text-[#ece7dd]/70 transition-colors hover:text-heat-bright"
              >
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
          'mx-auto w-full flex-1 px-5 pt-12 pb-24 sm:px-8',
          wide ? 'max-w-[1200px]' : 'max-w-[980px]',
        )}
      >
        {children}
      </motion.main>
      <PublicFooter />
    </div>
  );
}
