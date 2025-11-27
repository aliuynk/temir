import { AuthProvider } from '@/features/auth/components/AuthProvider';
import { cn, ThemeProvider, Toaster, TooltipProvider } from '@ac/ui';
import type { Metadata, Viewport } from 'next';
import { Inter, JetBrains_Mono } from 'next/font/google';
import './globals.css';

const inter = Inter({
  subsets: ['latin'],
  variable: '--font-sans',
  display: 'swap',
});

const jetbrainsMono = JetBrains_Mono({
  subsets: ['latin'],
  variable: '--font-mono',
  display: 'swap',
});

export const metadata: Metadata = {
  title: {
    default: 'Agent Commons',
    template: '%s | Agent Commons',
  },
  description: 'The App Store for AI Helpers. Discover, run, and build AI helpers that work across Slack, Notion, and the Web.',
  keywords: ['AI', 'helpers', 'automation', 'agents', 'marketplace', 'Slack', 'Notion'],
  authors: [{ name: 'Agent Commons' }],
  openGraph: {
    type: 'website',
    locale: 'en_US',
    siteName: 'Agent Commons',
  },
  twitter: {
    card: 'summary_large_image',
  },
  robots: {
    index: true,
    follow: true,
  },
};

export const viewport: Viewport = {
  themeColor: [
    { media: '(prefers-color-scheme: light)', color: 'white' },
    { media: '(prefers-color-scheme: dark)', color: '#0a0a0a' },
  ],
  width: 'device-width',
  initialScale: 1,
  maximumScale: 1,
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <AuthProvider>
      <html lang="en" suppressHydrationWarning>
        <body
          className={cn(
            inter.variable,
            jetbrainsMono.variable,
            'min-h-screen bg-background font-sans antialiased'
          )}
        >
          <ThemeProvider
            attribute="class"
            defaultTheme="system"
            enableSystem
            disableTransitionOnChange
          >
            <TooltipProvider delayDuration={300}>
              {children}
              <Toaster position="bottom-right" richColors closeButton />
            </TooltipProvider>
          </ThemeProvider>
        </body>
      </html>
    </AuthProvider>
  );
}
