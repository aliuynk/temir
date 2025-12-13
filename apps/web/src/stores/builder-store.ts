import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import type { HelperManifestInput as HelperManifest } from '@ac/types';

/**
 * Builder Store
 *
 * Manages the state for the helper creation wizard:
 * - Draft manifest being edited
 * - Wizard step navigation
 * - Validation state
 * - Auto-save persistence
 */

export type WizardStep = 
  | 'basics'        // Name, description, categories
  | 'inputs'        // Input field definitions
  | 'outputs'       // Output field definitions
  | 'pricing'       // Pricing configuration
  | 'permissions'   // Connectors, secrets, network
  | 'runtime'       // Execution level, webhook/container config
  | 'review';       // Final review before publish

export interface ManifestValidationState {
  valid: boolean;
  errors: Array<{ path: string; code: string; message: string }>;
  warnings: Array<{ path: string; code: string; message: string; suggestion?: string }>;
  lastValidated: string | null;
}

export interface BuilderState {
  // Current editing context
  editingHelperId: string | null;
  editingVersion: string | null;
  isNewHelper: boolean;

  // Draft manifest
  draft: Partial<HelperManifest>;
  originalManifest: HelperManifest | null;
  hasUnsavedChanges: boolean;

  // Wizard navigation
  currentStep: WizardStep;
  completedSteps: WizardStep[];
  
  // Validation state
  validation: ManifestValidationState;
  
  // UI state
  isSaving: boolean;
  lastSaved: string | null;
  error: string | null;

  // Actions
  startNewHelper: () => void;
  startEditingHelper: (helperId: string, version: string, manifest: HelperManifest) => void;
  updateDraft: (updates: Partial<HelperManifest>) => void;
  setStep: (step: WizardStep) => void;
  markStepComplete: (step: WizardStep) => void;
  setValidation: (validation: ManifestValidationState) => void;
  setSaving: (saving: boolean) => void;
  setLastSaved: (time: string) => void;
  setError: (error: string | null) => void;
  discardDraft: () => void;
  resetStore: () => void;
}

const initialState = {
  editingHelperId: null,
  editingVersion: null,
  isNewHelper: true,
  draft: {},
  originalManifest: null,
  hasUnsavedChanges: false,
  currentStep: 'basics' as WizardStep,
  completedSteps: [] as WizardStep[],
  validation: {
    valid: false,
    errors: [],
    warnings: [],
    lastValidated: null,
  },
  isSaving: false,
  lastSaved: null,
  error: null,
};

export const useBuilderStore = create<BuilderState>()(
  persist(
    (set, get) => ({
      ...initialState,

      startNewHelper: () => {
        set({
          editingHelperId: null,
          editingVersion: null,
          isNewHelper: true,
          draft: {
            schema: 'ac.manifest.v1',
            version: '0.1.0',
            surfaces: ['api'],
            inputs: [],
            outputs: [],
            pricing: {
              model: 'per_run',
              amount_minor: 100,
              currency: 'USD',
              platform_take_pct: 20,
            },
            host_requirements: {
              level: 'L1',
            },
          },
          originalManifest: null,
          hasUnsavedChanges: true,
          currentStep: 'basics',
          completedSteps: [],
          validation: initialState.validation,
          error: null,
        });
      },

      startEditingHelper: (helperId, version, manifest) => {
        set({
          editingHelperId: helperId,
          editingVersion: version,
          isNewHelper: false,
          draft: { ...manifest },
          originalManifest: manifest,
          hasUnsavedChanges: false,
          currentStep: 'basics',
          completedSteps: ['basics', 'inputs', 'outputs', 'pricing', 'permissions', 'runtime'],
          validation: initialState.validation,
          error: null,
        });
      },

      updateDraft: (updates) => {
        const current = get();
        set({
          draft: { ...current.draft, ...updates },
          hasUnsavedChanges: true,
          // Clear validation on changes
          validation: {
            ...current.validation,
            lastValidated: null,
          },
        });
      },

      setStep: (step) => {
        set({ currentStep: step });
      },

      markStepComplete: (step) => {
        const current = get();
        if (!current.completedSteps.includes(step)) {
          set({ completedSteps: [...current.completedSteps, step] });
        }
      },

      setValidation: (validation) => {
        set({ validation });
      },

      setSaving: (saving) => {
        set({ isSaving: saving });
      },

      setLastSaved: (time) => {
        set({
          lastSaved: time,
          hasUnsavedChanges: false,
        });
      },

      setError: (error) => {
        set({ error });
      },

      discardDraft: () => {
        const current = get();
        if (current.originalManifest) {
          set({
            draft: { ...current.originalManifest },
            hasUnsavedChanges: false,
            validation: initialState.validation,
          });
        } else {
          set(initialState);
        }
      },

      resetStore: () => {
        set(initialState);
      },
    }),
    {
      name: 'ac-builder-store',
      partialize: (state) => ({
        editingHelperId: state.editingHelperId,
        editingVersion: state.editingVersion,
        isNewHelper: state.isNewHelper,
        draft: state.draft,
        currentStep: state.currentStep,
        completedSteps: state.completedSteps,
        hasUnsavedChanges: state.hasUnsavedChanges,
      }),
    }
  )
);

// ============================================================================
// Derived Selectors
// ============================================================================

/**
 * Get wizard step order and calculate navigation state.
 */
export const WIZARD_STEPS: WizardStep[] = [
  'basics',
  'inputs',
  'outputs',
  'pricing',
  'permissions',
  'runtime',
  'review',
];

export function getStepIndex(step: WizardStep): number {
  return WIZARD_STEPS.indexOf(step);
}

export function getNextStep(current: WizardStep): WizardStep | null {
  const index = getStepIndex(current);
  if (index < 0) return null;
  const next = WIZARD_STEPS[index + 1];
  return next ?? null;
}

export function getPreviousStep(current: WizardStep): WizardStep | null {
  const index = getStepIndex(current);
  if (index < 0) return null;
  const prev = WIZARD_STEPS[index - 1];
  return prev ?? null;
}

export function getStepLabel(step: WizardStep): string {
  const labels: Record<WizardStep, string> = {
    basics: 'Basics',
    inputs: 'Inputs',
    outputs: 'Outputs',
    pricing: 'Pricing',
    permissions: 'Permissions',
    runtime: 'Runtime',
    review: 'Review',
  };
  return labels[step];
}

export function canProceedToStep(
  targetStep: WizardStep,
  completedSteps: WizardStep[],
  currentStep: WizardStep,
): boolean {
  const targetIndex = getStepIndex(targetStep);
  const currentIndex = getStepIndex(currentStep);

  // Can always go back
  if (targetIndex <= currentIndex) return true;

  // Can only go forward if all previous steps are complete
  for (let i = 0; i < targetIndex; i++) {
    const step = WIZARD_STEPS[i];
    if (!step) return false;
    if (!completedSteps.includes(step)) {
      return false;
    }
  }
  return true;
}
