import { Button } from '@ac/ui';
import { FileText, LayoutDashboard, Play, Settings } from 'lucide-react';
import Link from 'next/link';
import type { ReactNode } from 'react';

const navItems = [
  { href: '/console/helpers', label: 'Helpers', icon: LayoutDashboard },
  { href: '/console/runs', label: 'Runs', icon: Play },
  { href: '/console/receipts', label: 'Receipts', icon: FileText },
  { href: '/console/settings', label: 'Settings', icon: Settings },
];

export default function ConsoleLayout({ children }: { children: ReactNode }) {
  return (
    <div className="flex min-h-screen w-full flex-col bg-muted/40">
      <header className="sticky top-0 z-30 flex h-14 items-center gap-4 border-b bg-background px-4 sm:static sm:h-auto sm:border-0 sm:bg-transparent sm:px-6">
        <div className="flex w-full items-center justify-between py-4">
          <div className="flex items-center gap-2">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-primary text-primary-foreground font-bold">
              AC
            </div>
            <div>
              <h1 className="text-lg font-semibold leading-none tracking-tight">Console</h1>
              <p className="text-xs text-muted-foreground">Agent Commons</p>
            </div>
          </div>
          <div className="flex items-center gap-4">
            <div className="text-sm text-muted-foreground">
              Signed in as <span className="font-medium text-foreground">demo@agentcommons.app</span>
            </div>
          </div>
        </div>
      </header>
      <div className="flex flex-1 gap-4 p-4 sm:px-6 sm:py-0 md:gap-8">
        <aside className="hidden w-[200px] flex-col md:flex">
          <nav className="grid items-start gap-2">
            {navItems.map((item) => (
              <Button
                key={item.href}
                variant="ghost"
                className="justify-start gap-2 px-2"
                asChild
              >
                <Link href={item.href}>
                  <item.icon className="h-4 w-4" />
                  {item.label}
                </Link>
              </Button>
            ))}
          </nav>
          <div className="mt-auto">
            <div className="rounded-xl border bg-card text-card-foreground shadow p-4">
              <div className="space-y-2">
                <h4 className="font-semibold leading-none tracking-tight text-sm">Console Runner</h4>
                <p className="text-xs text-muted-foreground">
                  Test helpers before publishing.
                </p>
              </div>
            </div>
          </div>
        </aside>
        <main className="flex-1 items-start gap-4 p-4 sm:px-6 sm:py-0 md:gap-8 lg:grid-cols-3 xl:grid-cols-3">
          {children}
        </main>
      </div>
    </div>
  );
}
