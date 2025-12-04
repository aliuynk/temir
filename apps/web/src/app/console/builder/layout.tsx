import type { ReactNode } from 'react';

/**
 * Builder Layout
 *
 * Wraps builder pages with any common layout elements.
 * Currently passes through to console layout.
 */
export default function BuilderLayout({ children }: { children: ReactNode }) {
  return <>{children}</>;
}


