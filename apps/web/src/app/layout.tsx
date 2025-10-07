import type { ReactNode } from 'react';
import './globals.css';

export const metadata = {
  title: 'Agent Commons',
  description: 'Marketplace and builder console for AI helpers',
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en" suppressHydrationWarning>
      <body className="min-h-screen bg-background text-foreground antialiased">
        {children}
      </body>
    </html>
  );
}


