import { cn } from '@ac/ui';
import { ClerkProvider } from '@clerk/nextjs';
import type { Metadata } from 'next';
import { Inter } from 'next/font/google';
import './globals.css';

const inter = Inter({
  subsets: ['latin'],
  variable: '--font-sans',
});

export const metadata: Metadata = {
  title: 'Agent Commons',
  description: 'The marketplace for AI agents',
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <ClerkProvider>
      <html lang="en">
        <body className={cn(inter.className, inter.variable, 'min-h-screen bg-background font-sans antialiased')}>
          {children}
        </body>
      </html>
    </ClerkProvider>
  );
}
