import type { ReactNode } from 'react';

import { ConsoleLayout } from '@/components/console/console-layout';

export default function ConsoleRootLayout({ children }: { children: ReactNode }) {
  const billingEnabled = process.env.BILLING_ENABLED !== 'false';

  return <ConsoleLayout billingEnabled={billingEnabled}>{children}</ConsoleLayout>;
}
