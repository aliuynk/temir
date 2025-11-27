'use client';

import { ThemeProvider, TooltipProvider, Toaster } from '@ac/ui';
import { ClerkProvider } from '@clerk/nextjs';
import { type ReactNode, useEffect } from 'react';
import { useUIStore } from '@/stores/ui-store';

interface ProvidersProps {
  children: ReactNode;
}

/**
 * Application Providers
 * 
 * Wraps the application with all necessary context providers.
 * Order matters - providers at the bottom have access to providers above.
 */
export function Providers({ children }: ProvidersProps) {
  return (
    <ClerkProvider>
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

