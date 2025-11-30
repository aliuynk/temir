'use client';

import { ThemeProvider, TooltipProvider, Toaster } from '@ac/ui';
import { ClerkProvider } from '@clerk/nextjs';
import { QueryClientProvider } from '@tanstack/react-query';
import { ReactQueryDevtools } from '@tanstack/react-query-devtools';
import { type ReactNode, useEffect, useState } from 'react';

import { getQueryClient } from '@/lib/query-client';
import { useUIStore } from '@/stores/ui-store';

interface ProvidersProps {
  children: ReactNode;
}

/**
 * Application Providers
 * 
 * Wraps the application with all necessary context providers.
 * Order matters - providers at the bottom have access to providers above.
 * 
 * Provider hierarchy:
 * 1. ClerkProvider - Authentication
 * 2. QueryClientProvider - Server state management
 * 3. ThemeProvider - Dark/light mode
 * 4. TooltipProvider - Tooltip delays
 */
export function Providers({ children }: ProvidersProps) {
  // Get or create the query client
  // Using useState to ensure we create the client only once on the client
  const [queryClient] = useState(() => getQueryClient());

  return (
    <ClerkProvider>
      <QueryClientProvider client={queryClient}>
        <ThemeProvider
          attribute="class"
          defaultTheme="system"
          enableSystem
          disableTransitionOnChange
        >
          <TooltipProvider delayDuration={300}>
            {children}
            <Toaster position="bottom-right" />
            <CommandShortcutListener />
          </TooltipProvider>
        </ThemeProvider>
        {/* React Query Devtools - only visible in development */}
        <ReactQueryDevtools initialIsOpen={false} buttonPosition="bottom-left" />
      </QueryClientProvider>
    </ClerkProvider>
  );
}

/**
 * Keyboard Shortcut Listener
 * 
 * Listens for global keyboard shortcuts.
 */
function CommandShortcutListener() {
  const { toggleCommand } = useUIStore();
  
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      // Command palette: Cmd/Ctrl + K
      if ((e.metaKey || e.ctrlKey) && e.key === 'k') {
        e.preventDefault();
        toggleCommand();
      }
    };
    
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [toggleCommand]);
  
  return null;
}

/**
 * Console Providers
 * 
 * Additional providers specific to the console section.
 * Wraps console routes with tenant context, etc.
 */
interface ConsoleProvidersProps {
  children: ReactNode;
}

export function ConsoleProviders({ children }: ConsoleProvidersProps) {
  return (
    <>
      {children}
    </>
  );
}

