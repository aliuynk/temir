'use client';

import { Button, cn } from '@ac/ui';
import { Check, ChevronRight } from 'lucide-react';
import {
  useBuilderStore,
  WIZARD_STEPS,
  getStepLabel,
  canProceedToStep,
  type WizardStep,
} from '@/stores/builder-store';

/**
 * Wizard Navigation
 *
 * Displays step progress and allows navigation between wizard steps.
 * Supports both horizontal (desktop) and vertical (mobile) layouts.
 */

interface WizardNavProps {
  orientation?: 'horizontal' | 'vertical';
}

export function WizardNav({ orientation = 'horizontal' }: WizardNavProps) {
  const { currentStep, completedSteps, setStep } = useBuilderStore();

  const isHorizontal = orientation === 'horizontal';

  return (
    <nav
      className={cn(
        'flex gap-2',
        isHorizontal ? 'flex-row items-center justify-center flex-wrap' : 'flex-col'
      )}
      aria-label="Wizard steps"
    >
      {WIZARD_STEPS.map((step, index) => {
        const isComplete = completedSteps.includes(step);
        const isCurrent = currentStep === step;
        const canNavigate = canProceedToStep(step, completedSteps, currentStep);

        return (
          <div
            key={step}
            className={cn('flex items-center', isHorizontal && index > 0 && 'ml-2')}
          >
            {isHorizontal && index > 0 && (
              <ChevronRight className="h-4 w-4 text-muted-foreground mr-2 flex-shrink-0" />
            )}
            <WizardStepButton
              step={step}
              index={index}
              isComplete={isComplete}
              isCurrent={isCurrent}
              canNavigate={canNavigate}
              onClick={() => canNavigate && setStep(step)}
              orientation={orientation}
            />
          </div>
        );
      })}
    </nav>
  );
}

interface WizardStepButtonProps {
  step: WizardStep;
  index: number;
  isComplete: boolean;
  isCurrent: boolean;
  canNavigate: boolean;
  onClick: () => void;
  orientation: 'horizontal' | 'vertical';
}

function WizardStepButton({
  step,
  index,
  isComplete,
  isCurrent,
  canNavigate,
  onClick,
  orientation,
}: WizardStepButtonProps) {
  const isHorizontal = orientation === 'horizontal';
  const label = getStepLabel(step);

  return (
    <button
      type="button"
      onClick={onClick}
      disabled={!canNavigate}
      className={cn(
        'flex items-center gap-2 px-3 py-2 rounded-lg text-sm font-medium transition-colors',
        'focus:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2',
        isCurrent && 'bg-primary text-primary-foreground',
        !isCurrent && isComplete && 'bg-primary/10 text-primary hover:bg-primary/20',
        !isCurrent && !isComplete && canNavigate && 'text-muted-foreground hover:bg-muted',
        !isCurrent && !isComplete && !canNavigate && 'text-muted-foreground/50 cursor-not-allowed',
        isHorizontal ? '' : 'w-full justify-start'
      )}
      aria-current={isCurrent ? 'step' : undefined}
    >
      <span
        className={cn(
          'flex h-6 w-6 items-center justify-center rounded-full text-xs font-bold',
          isCurrent && 'bg-primary-foreground/20',
          !isCurrent && isComplete && 'bg-primary text-primary-foreground',
          !isCurrent && !isComplete && 'border-2 border-current'
        )}
      >
        {isComplete && !isCurrent ? (
          <Check className="h-3 w-3" />
        ) : (
          index + 1
        )}
      </span>
      <span className={cn(isHorizontal && 'hidden sm:inline')}>{label}</span>
    </button>
  );
}

// ============================================================================
// Compact Step Indicator (for mobile header)
// ============================================================================

export function WizardStepIndicator() {
  const { currentStep, completedSteps } = useBuilderStore();
  const currentIndex = WIZARD_STEPS.indexOf(currentStep);
  const totalSteps = WIZARD_STEPS.length;
  const completedCount = completedSteps.length;

  return (
    <div className="flex items-center gap-2 text-sm">
      <span className="font-medium">{getStepLabel(currentStep)}</span>
      <span className="text-muted-foreground">
        ({currentIndex + 1} of {totalSteps})
      </span>
      <div className="flex gap-1 ml-2">
        {WIZARD_STEPS.map((step, i) => (
          <div
            key={step}
            className={cn(
              'h-1.5 w-6 rounded-full transition-colors',
              i === currentIndex && 'bg-primary',
              i < currentIndex && completedSteps.includes(step) && 'bg-primary/60',
              i > currentIndex && 'bg-muted'
            )}
          />
        ))}
      </div>
    </div>
  );
}


