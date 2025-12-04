'use client';

import { useEffect } from 'react';
import { Button, Card, CardContent, Separator } from '@ac/ui';
import { ChevronLeft, ChevronRight, Save } from 'lucide-react';
import { useRouter } from 'next/navigation';

import {
  useBuilderStore,
  WIZARD_STEPS,
  getNextStep,
  getPreviousStep,
  getStepLabel,
  type WizardStep,
} from '@/stores/builder-store';

import { WizardNav, WizardStepIndicator } from './wizard/wizard-nav';
import { StepBasics } from './wizard/step-basics';
import { StepInputs } from './wizard/step-inputs';
import { StepOutputs } from './wizard/step-outputs';
import { StepPricing } from './wizard/step-pricing';
import { StepReview } from './wizard/step-review';

/**
 * Builder Wizard
 *
 * Multi-step wizard for creating and editing helpers.
 * Manages step navigation and renders the appropriate step component.
 */

interface BuilderWizardProps {
  mode: 'create' | 'edit';
  helperId?: string;
}

export function BuilderWizard({ mode, helperId }: BuilderWizardProps) {
  const router = useRouter();
  const {
    currentStep,
    setStep,
    completedSteps,
    hasUnsavedChanges,
    isNewHelper,
    startNewHelper,
    resetStore,
  } = useBuilderStore();

  // Initialize wizard for new helper
  useEffect(() => {
    if (mode === 'create' && isNewHelper === false) {
      startNewHelper();
    }
  }, [mode, isNewHelper, startNewHelper]);

  // Cleanup on unmount
  useEffect(() => {
    return () => {
      // Don't reset if navigating within builder
      // resetStore();
    };
  }, []);

  const nextStep = getNextStep(currentStep);
  const prevStep = getPreviousStep(currentStep);
  const isLastStep = currentStep === 'review';
  const isFirstStep = currentStep === 'basics';

  const canProceed = completedSteps.includes(currentStep);

  const handleNext = () => {
    if (nextStep) {
      setStep(nextStep);
    }
  };

  const handlePrevious = () => {
    if (prevStep) {
      setStep(prevStep);
    }
  };

  const handleCancel = () => {
    if (hasUnsavedChanges) {
      // TODO: Show confirmation dialog
      if (confirm('You have unsaved changes. Are you sure you want to leave?')) {
        resetStore();
        router.push('/console/builder');
      }
    } else {
      resetStore();
      router.push('/console/builder');
    }
  };

  return (
    <div className="flex flex-col min-h-[calc(100vh-8rem)]">
      {/* Header */}
      <div className="flex items-center justify-between mb-6">
        <div>
          <h1 className="text-2xl font-bold">
            {mode === 'create' ? 'Create New Helper' : 'Edit Helper'}
          </h1>
          <p className="text-muted-foreground">
            {mode === 'create'
              ? 'Build and publish a new AI helper to the marketplace'
              : `Editing helper: ${helperId}`}
          </p>
        </div>
        <div className="flex items-center gap-3">
          <Button variant="ghost" onClick={handleCancel}>
            Cancel
          </Button>
          <Button variant="outline" disabled={!hasUnsavedChanges}>
            <Save className="h-4 w-4 mr-2" />
            Save Draft
          </Button>
        </div>
      </div>

      {/* Step Navigation */}
      <Card className="mb-6">
        <CardContent className="py-4">
          <WizardNav orientation="horizontal" />
        </CardContent>
      </Card>

      {/* Step Content */}
      <Card className="flex-1">
        <CardContent className="p-6">
          <StepContent step={currentStep} />
        </CardContent>
      </Card>

      {/* Footer Navigation */}
      <div className="flex items-center justify-between mt-6 pt-6 border-t">
        <Button
          variant="outline"
          onClick={handlePrevious}
          disabled={isFirstStep}
        >
          <ChevronLeft className="h-4 w-4 mr-2" />
          Previous: {prevStep ? getStepLabel(prevStep) : ''}
        </Button>

        <div className="text-sm text-muted-foreground">
          <WizardStepIndicator />
        </div>

        {!isLastStep ? (
          <Button onClick={handleNext} disabled={!canProceed}>
            Next: {nextStep ? getStepLabel(nextStep) : ''}
            <ChevronRight className="h-4 w-4 ml-2" />
          </Button>
        ) : (
          <div /> // Empty div to maintain layout
        )}
      </div>
    </div>
  );
}

// ============================================================================
// Step Content Router
// ============================================================================

function StepContent({ step }: { step: WizardStep }) {
  switch (step) {
    case 'basics':
      return <StepBasics />;
    case 'inputs':
      return <StepInputs />;
    case 'outputs':
      return <StepOutputs />;
    case 'pricing':
      return <StepPricing />;
    case 'permissions':
      return <StepPermissions />;
    case 'settings':
      return <StepSettings />;
    case 'review':
      return <StepReview />;
    default:
      return <div>Unknown step</div>;
  }
}

// ============================================================================
// Placeholder Steps (to be implemented)
// ============================================================================

function StepPermissions() {
  const { markStepComplete } = useBuilderStore();

  useEffect(() => {
    markStepComplete('permissions');
  }, [markStepComplete]);

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-xl font-semibold">Permissions</h2>
        <p className="text-muted-foreground">
          Configure what connectors and secrets your helper needs access to.
        </p>
      </div>

      <Card>
        <CardContent className="p-6">
          <p className="text-muted-foreground">
            Permission configuration coming soon. Your helper will be able to access:
          </p>
          <ul className="list-disc list-inside mt-4 space-y-2 text-sm text-muted-foreground">
            <li>External APIs via HTTP proxy (domain allowlist)</li>
            <li>Slack workspaces (with OAuth)</li>
            <li>Notion pages (with OAuth)</li>
            <li>Custom secrets (stored securely)</li>
          </ul>
        </CardContent>
      </Card>
    </div>
  );
}

function StepSettings() {
  const { markStepComplete } = useBuilderStore();

  useEffect(() => {
    markStepComplete('settings');
  }, [markStepComplete]);

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-xl font-semibold">Settings</h2>
        <p className="text-muted-foreground">
          Configure guardrails, host requirements, and other advanced settings.
        </p>
      </div>

      <Card>
        <CardContent className="p-6">
          <p className="text-muted-foreground">
            Advanced settings coming soon. You'll be able to configure:
          </p>
          <ul className="list-disc list-inside mt-4 space-y-2 text-sm text-muted-foreground">
            <li>Budget limits per run</li>
            <li>Data classification for compliance</li>
            <li>Host level requirements (L1/L2/L3)</li>
            <li>Region restrictions</li>
            <li>Dry-run support</li>
          </ul>
        </CardContent>
      </Card>
    </div>
  );
}


