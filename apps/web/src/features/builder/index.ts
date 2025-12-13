// Builder Feature Module
//
// This module provides helper creation and management capabilities.
// It includes:
// - Zustand store for wizard state management
// - TanStack Query hooks for API operations
// - Manifest editor components
// - Builder wizard components

// Hooks
export {
  useHelpers,
  useHelper,
  useHelperVersions,
  useCreateHelper,
  useUpdateHelper,
  useDeleteHelper,
  useCreateVersion,
  usePublishVersion,
  useValidateManifest,
  useInvalidateBuilderQueries,
  builderKeys,
} from './hooks/use-builder';

// Store
export {
  useBuilderStore,
  WIZARD_STEPS,
  getStepIndex,
  getNextStep,
  getPreviousStep,
  getStepLabel,
  canProceedToStep,
  type WizardStep,
  type BuilderState,
  type ManifestValidationState,
} from '../../stores/builder-store';

// Components
export { BuilderWizard } from './components/builder-wizard';
export { HelpersList } from './components/helpers-list';
export { TestSandbox } from './components/test-sandbox';
export { VersionManager } from './components/version-manager';
export { ConnectOnboarding } from './components/connect-onboarding';
export { EarningsDashboard } from './components/earnings-dashboard';

// Manifest Editor Components
export * from './components/manifest-editor';

// Wizard Step Components
export * from './components/wizard';
