'use client';

import { useCallback, useEffect, useState } from 'react';
import {
  Button,
  Card,
  CardContent,
  Input,
  Label,
  Textarea,
  EmptyState,
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
  Badge,
} from '@ac/ui';
import { Plus, GripVertical, ChevronDown, Trash2 } from 'lucide-react';
import type { HelperManifestOutput } from '@ac/api-client';
import { useBuilderStore } from '@/stores/builder-store';
import { FieldTypeSelector, getFieldTypeIcon, type FieldType } from '../manifest-editor/field-type-selector';

/**
 * Step: Outputs
 *
 * Define the output fields that the helper will produce.
 */

export function StepOutputs() {
  const { draft, updateDraft, markStepComplete } = useBuilderStore();

  const outputs = (draft.outputs as HelperManifestOutput[]) || [];

  // Always mark as complete since outputs are optional
  useEffect(() => {
    markStepComplete('outputs');
  }, [markStepComplete]);

  const addOutput = useCallback(() => {
    const newOutput: HelperManifestOutput = {
      name: `output-${outputs.length + 1}`,
      type: 'string',
    };
    updateDraft({ outputs: [...outputs, newOutput] });
  }, [outputs, updateDraft]);

  const updateOutput = useCallback(
    (index: number, field: HelperManifestOutput) => {
      const newOutputs = [...outputs];
      newOutputs[index] = field;
      updateDraft({ outputs: newOutputs });
    },
    [outputs, updateDraft]
  );

  const removeOutput = useCallback(
    (index: number) => {
      updateDraft({ outputs: outputs.filter((_, i) => i !== index) });
    },
    [outputs, updateDraft]
  );

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-xl font-semibold">Output Fields</h2>
          <p className="text-muted-foreground">
            Define the results your helper will produce after execution.
          </p>
        </div>
        <Button onClick={addOutput}>
          <Plus className="h-4 w-4 mr-2" />
          Add Output
        </Button>
      </div>

      {outputs.length === 0 ? (
        <EmptyState
          icon={<GripVertical className="h-10 w-10" />}
          title="No outputs defined"
          description="Define output fields to document what your helper returns."
          action={
            <Button onClick={addOutput}>
              <Plus className="h-4 w-4 mr-2" />
              Add Your First Output
            </Button>
          }
        />
      ) : (
        <div className="space-y-4">
          {outputs.map((output, index) => (
            <OutputFieldEditor
              key={`${output.name}-${index}`}
              field={output}
              index={index}
              onUpdate={updateOutput}
              onRemove={removeOutput}
            />
          ))}

          <div className="flex justify-center">
            <Button variant="outline" onClick={addOutput}>
              <Plus className="h-4 w-4 mr-2" />
              Add Another Output
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}

// ============================================================================
// Output Field Editor
// ============================================================================

interface OutputFieldEditorProps {
  field: HelperManifestOutput;
  index: number;
  onUpdate: (index: number, field: HelperManifestOutput) => void;
  onRemove: (index: number) => void;
}

function OutputFieldEditor({
  field,
  index,
  onUpdate,
  onRemove,
}: OutputFieldEditorProps) {
  const [isOpen, setIsOpen] = useState(true);

  const updateField = useCallback(
    (updates: Partial<HelperManifestOutput>) => {
      onUpdate(index, { ...field, ...updates } as HelperManifestOutput);
    },
    [field, index, onUpdate]
  );

  const handleTypeChange = useCallback(
    (type: FieldType) => {
      const outputType = type === 'enum' ? 'string' : type;
      onUpdate(index, {
        name: field.name,
        label: field.label,
        description: field.description,
        type: outputType as HelperManifestOutput['type'],
      } as HelperManifestOutput);
    },
    [field, index, onUpdate]
  );

  const Icon = getFieldTypeIcon(field.type as FieldType);

  return (
    <Card className="relative group">
      <div className="absolute left-0 top-0 bottom-0 w-6 flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity cursor-grab">
        <GripVertical className="h-4 w-4 text-muted-foreground" />
      </div>

      <Collapsible open={isOpen} onOpenChange={setIsOpen}>
        <div className="flex items-center justify-between pl-8 pr-4 py-3 border-b">
          <div className="flex items-center gap-3">
            <Icon className="h-4 w-4 text-muted-foreground" />
            <div>
              <p className="font-medium text-sm">
                {field.label || field.name || 'Untitled Output'}
              </p>
              <p className="text-xs text-muted-foreground">{field.name}</p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <CollapsibleTrigger asChild>
              <Button variant="ghost" size="sm">
                <ChevronDown
                  className={`h-4 w-4 transition-transform ${isOpen ? 'rotate-180' : ''}`}
                />
              </Button>
            </CollapsibleTrigger>
            <Button
              variant="ghost"
              size="sm"
              onClick={() => onRemove(index)}
              className="text-destructive hover:text-destructive"
            >
              <Trash2 className="h-4 w-4" />
            </Button>
          </div>
        </div>

        <CollapsibleContent>
          <CardContent className="pl-8 pt-4 space-y-4">
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-2">
                <Label>Output Name (ID)</Label>
                <Input
                  value={field.name}
                  onChange={(e) => updateField({ name: e.target.value })}
                  placeholder="result"
                  pattern="[a-z0-9-]+"
                />
              </div>

              <div className="space-y-2">
                <Label>Display Label</Label>
                <Input
                  value={field.label || ''}
                  onChange={(e) => updateField({ label: e.target.value || undefined })}
                  placeholder="Result"
                />
              </div>
            </div>

            <div className="space-y-2">
              <Label>Description</Label>
              <Textarea
                value={field.description || ''}
                onChange={(e) => updateField({ description: e.target.value || undefined })}
                placeholder="Describe what this output contains..."
                rows={2}
              />
            </div>

            <div className="space-y-2">
              <Label>Output Type</Label>
              <FieldTypeSelector
                value={field.type as FieldType}
                onChange={handleTypeChange}
              />
            </div>

            {field.type === 'file' && (
              <div className="space-y-2">
                <Label>MIME Type (optional)</Label>
                <Input
                  value={(field as any).mime_type || ''}
                  onChange={(e) => updateField({ mime_type: e.target.value || undefined } as any)}
                  placeholder="application/pdf"
                />
              </div>
            )}
          </CardContent>
        </CollapsibleContent>
      </Collapsible>
    </Card>
  );
}


