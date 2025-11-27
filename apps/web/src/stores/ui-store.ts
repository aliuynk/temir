import { create } from 'zustand';
import { persist } from 'zustand/middleware';

/**
 * UI Store
 * 
 * Manages global UI state including:
 * - Sidebar state (open/collapsed)
 * - Command palette visibility
 * - Mobile navigation
 * - Toast queue (if not using sonner directly)
 */

interface UIState {
  // Sidebar
  sidebarOpen: boolean;
  sidebarCollapsed: boolean;
  setSidebarOpen: (open: boolean) => void;
  setSidebarCollapsed: (collapsed: boolean) => void;
  toggleSidebar: () => void;
  
  // Command Palette
  commandOpen: boolean;
  setCommandOpen: (open: boolean) => void;
  toggleCommand: () => void;
  
  // Mobile Navigation
  mobileNavOpen: boolean;
  setMobileNavOpen: (open: boolean) => void;
  
  // Sheet/Modal Stack
  activeSheet: string | null;
  setActiveSheet: (sheet: string | null) => void;
  
  // Global Loading States
  globalLoading: boolean;
  setGlobalLoading: (loading: boolean) => void;
}

export const useUIStore = create<UIState>()(
  persist(
    (set) => ({
      // Sidebar
      sidebarOpen: true,
      sidebarCollapsed: false,
      setSidebarOpen: (open) => set({ sidebarOpen: open }),
      setSidebarCollapsed: (collapsed) => set({ sidebarCollapsed: collapsed }),
      toggleSidebar: () => set((state) => ({ 
        sidebarCollapsed: !state.sidebarCollapsed 
      })),
      
      // Command Palette
      commandOpen: false,
      setCommandOpen: (open) => set({ commandOpen: open }),
      toggleCommand: () => set((state) => ({ commandOpen: !state.commandOpen })),
      
      // Mobile Navigation
      mobileNavOpen: false,
      setMobileNavOpen: (open) => set({ mobileNavOpen: open }),
      
      // Sheet/Modal
      activeSheet: null,
      setActiveSheet: (sheet) => set({ activeSheet: sheet }),
      
      // Global Loading
      globalLoading: false,
      setGlobalLoading: (loading) => set({ globalLoading: loading }),
    }),
    {
      name: 'ac-ui-storage',
      partialize: (state) => ({
        sidebarCollapsed: state.sidebarCollapsed,
      }),
    }
  )
);

// Keyboard shortcut hook
export function useCommandShortcut() {
  const { toggleCommand } = useUIStore();
  
  if (typeof window !== 'undefined') {
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key === 'k') {
        e.preventDefault();
        toggleCommand();
      }
    };
    
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }
}

