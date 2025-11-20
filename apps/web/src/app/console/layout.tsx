import { ConsoleHeader } from '@/features/console/components/console-header';
import { ConsoleSidebar } from '@/features/console/components/console-sidebar';
import type { ReactNode } from 'react';

export default function ConsoleLayout({ children }: { children: ReactNode }) {
  return (
    <div className="flex min-h-screen w-full bg-muted/40">
      <ConsoleSidebar />
      <div className="flex flex-1 flex-col">
        <ConsoleHeader />
        <main className="flex-1 gap-4 p-4 sm:px-6 sm:py-0 md:gap-8 lg:grid-cols-3 xl:grid-cols-3 pt-6">
          {children}
        </main>
      </div>
    </div>
  );
}
