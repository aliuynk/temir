import type { ReactNode } from 'react';

import { storedAdminKey } from '../lib/api';
import { Link, navigate } from '../lib/router';
import { GithubMark, Logo } from './brand';
import { Button, cx } from './ui';

export const GITHUB_URL = 'https://github.com/aliuynk/temir';

export function PublicNav({
  tone = 'auto',
  links = true,
}: {
  tone?: 'auto' | 'light';
  links?: boolean;
}) {
  const signedIn = typeof window !== 'undefined' && !!storedAdminKey();
  const linkClass = cx(
    'text-sm font-medium transition-colors',
    tone === 'light' ? 'text-[#b9b5aa] hover:text-white' : 'text-ink-2 hover:text-ink',
  );
  return (
    <header className="relative z-20 mx-auto flex h-16 w-full max-w-[1200px] items-center justify-between px-5 sm:px-8">
      <Link href="/" aria-label="Temir home">
        <Logo tone={tone} />
      </Link>
      {links && (
        <nav className="hidden items-center gap-7 md:flex">
          <a href="/#how" className={linkClass}>
            How it works
          </a>
          <Link href="/models" className={linkClass}>
            Models
          </Link>
          <Link href="/verify" className={linkClass}>
            Verifier
          </Link>
          <a href="/#pricing" className={linkClass}>
            Pricing
          </a>
          <a
            href={GITHUB_URL}
            target="_blank"
            rel="noreferrer"
            className={cx(linkClass, 'inline-flex items-center gap-1.5')}
          >
            <GithubMark /> GitHub
          </a>
        </nav>
      )}
      <div className="flex items-center gap-2">
        {signedIn ? (
          <Button size="sm" variant="primary" onClick={() => navigate('/app')}>
            Dashboard
          </Button>
        ) : (
          <>
            <Button
              size="sm"
              variant="ghost"
              className={
                tone === 'light'
                  ? '!text-[#d8d4c9] hover:!bg-white/10 hover:!text-white'
                  : undefined
              }
              onClick={() => navigate('/signin')}
            >
              Sign in
            </Button>
            <Button size="sm" variant="primary" onClick={() => navigate('/start')}>
              Start free
            </Button>
          </>
        )}
      </div>
    </header>
  );
}

export function PublicFooter() {
  return (
    <footer className="border-t border-line bg-page">
      <div className="mx-auto flex max-w-[1200px] flex-col gap-6 px-5 py-10 sm:flex-row sm:items-center sm:justify-between sm:px-8">
        <div className="flex items-center gap-4">
          <Logo />
          <span className="text-[13px] text-ink-3">
            Spend limits and signed receipts for AI agents.
          </span>
        </div>
        <nav className="flex flex-wrap gap-5 text-[13px] text-ink-2">
          <Link href="/demo" className="hover:text-ink">
            Live demo
          </Link>
          <Link href="/models" className="hover:text-ink">
            Models and prices
          </Link>
          <Link href="/verify" className="hover:text-ink">
            Verify a receipt
          </Link>
          <a
            href={`${GITHUB_URL}/blob/main/docs/receipt-spec.md`}
            className="hover:text-ink"
            target="_blank"
            rel="noreferrer"
          >
            Receipt format
          </a>
          <a href={GITHUB_URL} className="hover:text-ink" target="_blank" rel="noreferrer">
            GitHub · MIT
          </a>
        </nav>
      </div>
    </footer>
  );
}

export function PublicPage({ children, wide }: { children: ReactNode; wide?: boolean }) {
  return (
    <div className="flex min-h-dvh flex-col bg-page">
      <PublicNav />
      <main
        className={cx(
          'mx-auto w-full flex-1 px-5 pt-6 pb-20 sm:px-8',
          wide ? 'max-w-[1200px]' : 'max-w-[980px]',
        )}
      >
        {children}
      </main>
      <PublicFooter />
    </div>
  );
}
