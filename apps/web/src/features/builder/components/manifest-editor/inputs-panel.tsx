'use client';

import { useCallback } from 'react';
import {
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  EmptyState,
} from '@ac/ui';
import { Plus, GripVertical } from 'lucide-react';
import type { HelperManifestInput } from '@ac/api-client';

import { InputFieldEditor } from './input-field-editor';

/**
 * Inputs Panel
 *
 * Manages the collection of input field definitions for a helper manifest.
 * Provides add/remove/reorder functionality.
 */

interface InputsPanelProps {
  inputs: HelperManifestInput[];
  onChange: (inputs: HelperManifestInput[]) => void;
}

export function InputsPanel({ inputs, onChange }: InputsPanelProps) {
  const addInput = useCallback(() => {
    const newInput: HelperManifestInput = {
      name: `input-${inputs.length + 1}`,
      type: 'string',
      required: true,
    };
    onChange([...inputs, newInput]);
  }, [inputs, onChange]);

  const updateInput = useCallback(
    (index: number, field: HelperManifestInput) => {
      const newInputs = [...inputs];
      newInputs[index] = field;
      onChange(newInputs);
    },
    [inputs, onChange]
  );

  const removeInput = useCallback(
    (index: number) => {
      onChange(inputs.filter((_, i) => i !== index));
    },
    [inputs, onChange]
  );

  const moveInput = useCallback(
    (fromIndex: number, toIndex: number) => {
      if (toIndex < 0 || toIndex >= inputs.length) return;

      const newInputs = [...inputs];
      const [moved] = newInputs.splice(fromIndex, 1);
      newInputs.splice(toIndex, 0, moved);
      onChange(newInputs);
    },
    [inputs, onChange]
  );

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h3 className="text-lg font-semibold">Input Fields</h3>
          <p className="text-sm text-muted-foreground">
            Define the inputs that users will provide when running your helper.
          </p>
        </div>
        <Button onClick={addInput}>
          <Plus className="h-4 w-4 mr-2" />
          Add Input
        </Button>
      </div>

      {inputs.length === 0 ? (
        <EmptyState
          icon={<GripVertical className="h-10 w-10" />}
          title="No inputs defined"
          description="Add input fields to collect data from users when they run your helper."
          action={
            <Button onClick={addInput}>
              <Plus className="h-4 w-4 mr-2" />
              Add Your First Input
            </Button>
          }
        />
      ) : (
        <div className="space-y-4">
          {inputs.map((input, index) => (
            <InputFieldEditor
              key={`${input.name}-${index}`}
              field={input}
              index={index}
              onUpdate={updateInput}
              onRemove={removeInput}
              onMoveUp={index > 0 ? () => moveInput(index, index - 1) : undefined}
              onMoveDown={
                index < inputs.length - 1 ? () => moveInput(index, index + 1) : undefined
              }
            />
          ))}
        </div>
      )}

      {inputs.length > 0 && (
        <div className="flex justify-center">
          <Button variant="outline" onClick={addInput}>
            <Plus className="h-4 w-4 mr-2" />
            Add Another Input
          </Button>
        </div>
      )}
    </div>
  );
}


