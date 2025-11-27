import { ConsoleLayout } from '@/components/console/console-layout';
import type { ReactNode } from 'react';

export default function ConsoleRootLayout({ children }: { children: ReactNode }) {
  return <ConsoleLayout>{children}</ConsoleLayout>;
}
