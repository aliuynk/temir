import type { ReactNode } from 'react';
import Link from 'next/link';
import { cn } from '@ac/ui';

const navItems = [
  { href: '/console/helpers', label: 'Helpers' },
  { href: '/console/runs', label: 'Runs (soon)' },
  { href: '/console/receipts', label: 'Receipts (soon)' },
];

export default function ConsoleLayout({ children }: { children: ReactNode }) {
  return (
    <div className="flex min-h-screen flex-col bg-slate-50">
      <header className="border-b bg-white">
        <div className="mx-auto flex w-full max-w-6xl items-center justify-between px-6 py-4">
          <div>
            <p className="text-xs uppercase tracking-widest text-slate-400">Agent Commons</p>
            <h1 className="text-lg font-semibold text-slate-900">Console</h1>
          </div>
          <div className="text-sm text-slate-500">
            Signed in as <span className="font-medium text-slate-900">demo@agentcommons.app</span>
          </div>
        </div>
      </header>
      <div className="flex flex-1">
        <aside className="w-64 border-r bg-white">
          <div className="px-6 py-6">
            <nav className="space-y-2">
              {navItems.map((item) => (
                <Link
                  key={item.href}
                  href={item.href}
                  className={cn(
                    'block rounded-md px-3 py-2 text-sm font-medium text-slate-600 transition hover:bg-slate-100 hover:text-slate-900',
                  )}
                >
                  {item.label}
                </Link>
              ))}
            </nav>
            <div className="mt-8 rounded-lg border border-dashed border-slate-200 bg-slate-50 p-4 text-xs text-slate-500">
              Console Runner is ideal for builders and power users to test helpers before
              publishing.
            </div>
          </div>
        </aside>
        <main className="flex-1 px-6 py-10">{children}</main>
      </div>
    </div>
  );
}
