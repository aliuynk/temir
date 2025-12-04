/**
 * Slack Integration Store
 *
 * Manages client-side state for Slack integration including:
 * - Active installation selection
 * - OAuth flow state
 * - Helper configuration UI state
 */

import { create } from 'zustand';
import { persist, createJSONStorage } from 'zustand/middleware';
import type { SlackInstallation, SlackHelperConfig } from '@ac/api-client';

// =============================================================================
// Types
// =============================================================================

export interface SlackOAuthState {
  /** Whether OAuth flow is in progress */
  isConnecting: boolean;
  /** Error message from OAuth flow */
  error: string | null;
  /** Success message from OAuth flow */
  successTeam: string | null;
}

export interface SlackHelperConfigState {
  /** Currently editing helper configuration */
  editingHelperId: string | null;
  /** Pending changes to helper configuration */
  pendingChanges: Partial<SlackHelperConfig> | null;
}

export interface SlackState {
  // Installation Selection
  /** Currently selected installation ID */
  selectedInstallationId: string | null;
  /** Set selected installation */
  selectInstallation: (id: string | null) => void;

  // OAuth Flow
  oauth: SlackOAuthState;
  /** Start OAuth flow */
  startOAuth: () => void;
  /** Complete OAuth flow with success */
  completeOAuth: (teamName: string) => void;
  /** Fail OAuth flow with error */
  failOAuth: (error: string) => void;
  /** Reset OAuth state */
  resetOAuth: () => void;

  // Helper Configuration
  helperConfig: SlackHelperConfigState;
  /** Start editing a helper configuration */
  startEditingHelper: (helperId: string, currentConfig?: Partial<SlackHelperConfig>) => void;
  /** Update pending changes */
  updatePendingChanges: (changes: Partial<SlackHelperConfig>) => void;
  /** Cancel editing */
  cancelEditingHelper: () => void;
  /** Clear helper config state */
  clearHelperConfig: () => void;

  // UI State
  /** Whether add helper modal is open */
  isAddHelperModalOpen: boolean;
  /** Open add helper modal */
  openAddHelperModal: () => void;
  /** Close add helper modal */
  closeAddHelperModal: () => void;

  /** Whether disconnect confirmation is open */
  isDisconnectConfirmOpen: boolean;
  /** Installation pending disconnect */
  pendingDisconnectId: string | null;
  /** Open disconnect confirmation */
  openDisconnectConfirm: (installationId: string) => void;
  /** Close disconnect confirmation */
  closeDisconnectConfirm: () => void;

  // Reset
  /** Reset all state */
  reset: () => void;
}

// =============================================================================
// Initial State
// =============================================================================

const initialOAuthState: SlackOAuthState = {
  isConnecting: false,
  error: null,
  successTeam: null,
};

const initialHelperConfigState: SlackHelperConfigState = {
  editingHelperId: null,
  pendingChanges: null,
};

// =============================================================================
// Store
// =============================================================================

export const useSlackStore = create<SlackState>()(
  persist(
    (set, get) => ({
      // Installation Selection
      selectedInstallationId: null,
      selectInstallation: (id) =>
        set({
          selectedInstallationId: id,
          helperConfig: initialHelperConfigState,
        }),

      // OAuth Flow
      oauth: initialOAuthState,
      startOAuth: () =>
        set({
          oauth: { isConnecting: true, error: null, successTeam: null },
        }),
      completeOAuth: (teamName) =>
        set({
          oauth: { isConnecting: false, error: null, successTeam: teamName },
        }),
      failOAuth: (error) =>
        set({
          oauth: { isConnecting: false, error, successTeam: null },
        }),
      resetOAuth: () => set({ oauth: initialOAuthState }),

      // Helper Configuration
      helperConfig: initialHelperConfigState,
      startEditingHelper: (helperId, currentConfig) =>
        set({
          helperConfig: {
            editingHelperId: helperId,
            pendingChanges: currentConfig || null,
          },
        }),
      updatePendingChanges: (changes) =>
        set((state) => ({
          helperConfig: {
            ...state.helperConfig,
            pendingChanges: {
              ...state.helperConfig.pendingChanges,
              ...changes,
            },
          },
        })),
      cancelEditingHelper: () =>
        set({ helperConfig: initialHelperConfigState }),
      clearHelperConfig: () =>
        set({ helperConfig: initialHelperConfigState }),

      // UI State
      isAddHelperModalOpen: false,
      openAddHelperModal: () => set({ isAddHelperModalOpen: true }),
      closeAddHelperModal: () => set({ isAddHelperModalOpen: false }),

      isDisconnectConfirmOpen: false,
      pendingDisconnectId: null,
      openDisconnectConfirm: (installationId) =>
        set({
          isDisconnectConfirmOpen: true,
          pendingDisconnectId: installationId,
        }),
      closeDisconnectConfirm: () =>
        set({
          isDisconnectConfirmOpen: false,
          pendingDisconnectId: null,
        }),

      // Reset
      reset: () =>
        set({
          selectedInstallationId: null,
          oauth: initialOAuthState,
          helperConfig: initialHelperConfigState,
          isAddHelperModalOpen: false,
          isDisconnectConfirmOpen: false,
          pendingDisconnectId: null,
        }),
    }),
    {
      name: 'slack-integration',
      storage: createJSONStorage(() => sessionStorage),
      partialize: (state) => ({
        // Only persist installation selection
        selectedInstallationId: state.selectedInstallationId,
      }),
    },
  ),
);

// =============================================================================
// Selectors
// =============================================================================

/**
 * Check if an OAuth result should be processed from URL params.
 */
export function shouldProcessOAuthResult(searchParams: URLSearchParams): boolean {
  return searchParams.has('slack');
}

/**
 * Parse OAuth result from URL params.
 */
export function parseOAuthResult(searchParams: URLSearchParams): {
  success: boolean;
  teamName?: string;
  error?: string;
} {
  const status = searchParams.get('slack');
  const team = searchParams.get('team');
  const message = searchParams.get('message');

  if (status === 'success' && team) {
    return { success: true, teamName: team };
  }

  return {
    success: false,
    error: message || 'Connection failed. Please try again.',
  };
}


