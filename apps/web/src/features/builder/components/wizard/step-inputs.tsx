'use client';

import type { HelperManifestInput } from '@temir/api-client';
import { useEffect } from 'react';

import { useBuilderStore } from '@/stores/builder-store';

import { InputsPanel } from '../manifest-editor/inputs-panel';

/**
 * Step: Inputs
 *
 * Define the input fields that users will provide when running the helper.
 */

export function StepInputs() {
  const { draft, updateDraft, markStepComplete } = useBuilderStore();

  const inputs = (draft.inputs as HelperManifestInput[]) || [];

  // Always mark as complete since inputs are optional
  useEffect(() => {
    markStepComplete('inputs');
  }, [markStepComplete]);

  const handleInputsChange = (newInputs: HelperManifestInput[]) => {
    updateDraft({ inputs: newInputs });
  };

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-xl font-semibold">Input Fields</h2>
        <p className="text-muted-foreground">
          Define the data your helper needs from users. You can add, remove, and reorder fields.
        </p>
      </div>

      <InputsPanel inputs={inputs} onChange={handleInputsChange} />
    </div>
  );
}
