'use client';

import { useState, useCallback } from 'react';
import {
  Button,
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  Input,
  Label,
  Switch,
  Textarea,
  Badge,
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from '@ac/ui';
import {
  GripVertical,
  ChevronDown,
  Trash2,
  Plus,
  X,
} from 'lucide-react';
import type { HelperManifestInput } from '@ac/api-client';

import { FieldTypeSelector, type FieldType, getFieldTypeIcon } from './field-type-selector';

/**
 * Input Field Editor
 *
 * Provides a visual editor for defining helper input fields.
 * Supports all manifest input types with type-specific configuration.
 */

interface InputFieldEditorProps {
  field: HelperManifestInput;
  index: number;
  onUpdate: (index: number, field: HelperManifestInput) => void;
  onRemove: (index: number) => void;
  onMoveUp?: () => void;
  onMoveDown?: () => void;
}

export function InputFieldEditor({
  field,
  index,
  onUpdate,
  onRemove,
  onMoveUp,
  onMoveDown,
}: InputFieldEditorProps) {
  const [isOpen, setIsOpen] = useState(true);

  const updateField = useCallback(
    (updates: Partial<HelperManifestInput>) => {
      onUpdate(index, { ...field, ...updates } as HelperManifestInput);
    },
    [field, index, onUpdate]
  );

  const handleTypeChange = useCallback(
    (type: FieldType) => {
      // Reset type-specific fields when type changes
      const baseField = {
        name: field.name,
        label: field.label,
        description: field.description,
        required: field.required,
        ui: field.ui,
      };

      const typeDefaults: Record<FieldType, Partial<HelperManifestInput>> = {
        string: { type: 'string', multiline: false },
        number: { type: 'number' },
        boolean: { type: 'boolean' },
        enum: { type: 'enum', options: [{ value: 'option1', label: 'Option 1' }] },
        file: { type: 'file', accept: ['*/*'], max_size_mb: 25 },
        json: { type: 'json' },
      };

      onUpdate(index, { ...baseField, ...typeDefaults[type] } as HelperManifestInput);
    },
    [field, index, onUpdate]
  );

  const Icon = getFieldTypeIcon(field.type);

  return (
    <Card className="relative group">
      {/* Drag handle */}
      <div className="absolute left-0 top-0 bottom-0 w-6 flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity cursor-grab">
        <GripVertical className="h-4 w-4 text-muted-foreground" />
      </div>

      <Collapsible open={isOpen} onOpenChange={setIsOpen}>
        <CardHeader className="pl-8 py-3">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-3">
              <Icon className="h-4 w-4 text-muted-foreground" />
              <div>
                <CardTitle className="text-sm font-medium">
                  {field.label || field.name || 'Untitled Field'}
                </CardTitle>
                <p className="text-xs text-muted-foreground">{field.name}</p>
              </div>
              {field.required !== false && (
                <Badge variant="secondary" className="text-xs">
                  Required
                </Badge>
              )}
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
        </CardHeader>

        <CollapsibleContent>
          <CardContent className="pl-8 pt-0 space-y-4">
            {/* Basic Info */}
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-2">
                <Label htmlFor={`field-${index}-name`}>Field Name (ID)</Label>
                <Input
                  id={`field-${index}-name`}
                  value={field.name}
                  onChange={(e) => updateField({ name: e.target.value })}
                  placeholder="my-field"
                  pattern="[a-z0-9-]+"
                />
                <p className="text-xs text-muted-foreground">
                  Lowercase letters, numbers, and hyphens only
                </p>
              </div>

              <div className="space-y-2">
                <Label htmlFor={`field-${index}-label`}>Display Label</Label>
                <Input
                  id={`field-${index}-label`}
                  value={field.label || ''}
                  onChange={(e) => updateField({ label: e.target.value || undefined })}
                  placeholder="My Field"
                />
              </div>
            </div>

            <div className="space-y-2">
              <Label htmlFor={`field-${index}-description`}>Description</Label>
              <Textarea
                id={`field-${index}-description`}
                value={field.description || ''}
                onChange={(e) => updateField({ description: e.target.value || undefined })}
                placeholder="Describe what this field is for..."
                rows={2}
              />
            </div>

            <div className="flex items-center justify-between gap-4">
              <div className="space-y-2">
                <Label>Field Type</Label>
                <FieldTypeSelector
                  value={field.type}
                  onChange={handleTypeChange}
                />
              </div>

              <div className="flex items-center gap-2">
                <Switch
                  id={`field-${index}-required`}
                  checked={field.required !== false}
                  onCheckedChange={(checked) =>
                    updateField({ required: checked ? undefined : false })
                  }
                />
                <Label htmlFor={`field-${index}-required`}>Required</Label>
              </div>
            </div>

            {/* Type-specific options */}
            <TypeSpecificOptions field={field} onUpdate={updateField} index={index} />

            {/* UI Options */}
            <div className="border-t pt-4 mt-4">
              <Label className="text-sm font-medium mb-3 block">UI Options</Label>
              <div className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-2">
                  <Label htmlFor={`field-${index}-placeholder`}>Placeholder</Label>
                  <Input
                    id={`field-${index}-placeholder`}
                    value={field.ui?.placeholder || ''}
                    onChange={(e) =>
                      updateField({
                        ui: { ...field.ui, placeholder: e.target.value || undefined },
                      })
                    }
                    placeholder="Enter placeholder text..."
                  />
                </div>

                <div className="space-y-2">
                  <Label htmlFor={`field-${index}-helper-text`}>Helper Text</Label>
                  <Input
                    id={`field-${index}-helper-text`}
                    value={field.ui?.helper_text || ''}
                    onChange={(e) =>
                      updateField({
                        ui: { ...field.ui, helper_text: e.target.value || undefined },
                      })
                    }
                    placeholder="Additional instructions..."
                  />
                </div>
              </div>
            </div>
          </CardContent>
        </CollapsibleContent>
      </Collapsible>
    </Card>
  );
}

// ============================================================================
// Type-Specific Options
// ============================================================================

interface TypeSpecificOptionsProps {
  field: HelperManifestInput;
  onUpdate: (updates: Partial<HelperManifestInput>) => void;
  index: number;
}

function TypeSpecificOptions({ field, onUpdate, index }: TypeSpecificOptionsProps) {
  switch (field.type) {
    case 'string':
      return <StringOptions field={field} onUpdate={onUpdate} index={index} />;
    case 'number':
      return <NumberOptions field={field} onUpdate={onUpdate} index={index} />;
    case 'enum':
      return <EnumOptions field={field} onUpdate={onUpdate} index={index} />;
    case 'file':
      return <FileOptions field={field} onUpdate={onUpdate} index={index} />;
    case 'json':
      return <JsonOptions field={field} onUpdate={onUpdate} index={index} />;
    default:
      return null;
  }
}

function StringOptions({
  field,
  onUpdate,
  index,
}: TypeSpecificOptionsProps & { field: Extract<HelperManifestInput, { type: 'string' }> }) {
  return (
    <div className="space-y-4 border-t pt-4">
      <div className="flex items-center gap-2">
        <Switch
          id={`field-${index}-multiline`}
          checked={field.multiline || false}
          onCheckedChange={(checked) => onUpdate({ multiline: checked })}
        />
        <Label htmlFor={`field-${index}-multiline`}>Multi-line (textarea)</Label>
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <div className="space-y-2">
          <Label htmlFor={`field-${index}-min-length`}>Min Length</Label>
          <Input
            id={`field-${index}-min-length`}
            type="number"
            min={0}
            value={field.min_length ?? ''}
            onChange={(e) =>
              onUpdate({ min_length: e.target.value ? Number(e.target.value) : undefined })
            }
          />
        </div>

        <div className="space-y-2">
          <Label htmlFor={`field-${index}-max-length`}>Max Length</Label>
          <Input
            id={`field-${index}-max-length`}
            type="number"
            min={1}
            value={field.max_length ?? ''}
            onChange={(e) =>
              onUpdate({ max_length: e.target.value ? Number(e.target.value) : undefined })
            }
          />
        </div>
      </div>

      <div className="space-y-2">
        <Label htmlFor={`field-${index}-default`}>Default Value</Label>
        <Input
          id={`field-${index}-default`}
          value={(field.default as string) ?? ''}
          onChange={(e) => onUpdate({ default: e.target.value || undefined })}
          placeholder="Default text..."
        />
      </div>
    </div>
  );
}

function NumberOptions({
  field,
  onUpdate,
  index,
}: TypeSpecificOptionsProps & { field: Extract<HelperManifestInput, { type: 'number' }> }) {
  return (
    <div className="grid gap-4 sm:grid-cols-3 border-t pt-4">
      <div className="space-y-2">
        <Label htmlFor={`field-${index}-min`}>Minimum</Label>
        <Input
          id={`field-${index}-min`}
          type="number"
          value={field.min ?? ''}
          onChange={(e) => onUpdate({ min: e.target.value ? Number(e.target.value) : undefined })}
        />
      </div>

      <div className="space-y-2">
        <Label htmlFor={`field-${index}-max`}>Maximum</Label>
        <Input
          id={`field-${index}-max`}
          type="number"
          value={field.max ?? ''}
          onChange={(e) => onUpdate({ max: e.target.value ? Number(e.target.value) : undefined })}
        />
      </div>

      <div className="space-y-2">
        <Label htmlFor={`field-${index}-step`}>Step</Label>
        <Input
          id={`field-${index}-step`}
          type="number"
          min={0}
          step="any"
          value={field.step ?? ''}
          onChange={(e) => onUpdate({ step: e.target.value ? Number(e.target.value) : undefined })}
        />
      </div>

      <div className="space-y-2">
        <Label htmlFor={`field-${index}-default`}>Default Value</Label>
        <Input
          id={`field-${index}-default`}
          type="number"
          value={(field.default as number) ?? ''}
          onChange={(e) =>
            onUpdate({ default: e.target.value ? Number(e.target.value) : undefined })
          }
        />
      </div>
    </div>
  );
}

function EnumOptions({
  field,
  onUpdate,
  index,
}: TypeSpecificOptionsProps & { field: Extract<HelperManifestInput, { type: 'enum' }> }) {
  const options = field.options || [];

  const addOption = () => {
    onUpdate({
      options: [...options, { value: `option${options.length + 1}`, label: '' }],
    });
  };

  const updateOption = (optIndex: number, updates: { value?: string; label?: string }) => {
    const newOptions = [...options];
    const current = newOptions[optIndex];
    if (!current) return;
    newOptions[optIndex] = {
      value: updates.value ?? current.value,
      label: updates.label ?? current.label,
    };
    onUpdate({ options: newOptions });
  };

  const removeOption = (optIndex: number) => {
    onUpdate({ options: options.filter((_, i) => i !== optIndex) });
  };

  return (
    <div className="space-y-4 border-t pt-4">
      <div className="flex items-center justify-between">
        <Label>Options</Label>
        <Button variant="outline" size="sm" onClick={addOption}>
          <Plus className="h-4 w-4 mr-1" />
          Add Option
        </Button>
      </div>

      <div className="space-y-2">
        {options.map((option, optIndex) => (
          <div key={optIndex} className="flex items-center gap-2">
            <Input
              value={option.value}
              onChange={(e) => updateOption(optIndex, { value: e.target.value })}
              placeholder="Value"
              className="flex-1"
            />
            <Input
              value={option.label || ''}
              onChange={(e) => updateOption(optIndex, { label: e.target.value })}
              placeholder="Display label (optional)"
              className="flex-1"
            />
            <Button
              variant="ghost"
              size="sm"
              onClick={() => removeOption(optIndex)}
              disabled={options.length <= 1}
            >
              <X className="h-4 w-4" />
            </Button>
          </div>
        ))}
      </div>

      <div className="space-y-2">
        <Label htmlFor={`field-${index}-default`}>Default Value</Label>
        <Input
          id={`field-${index}-default`}
          value={(field.default as string) ?? ''}
          onChange={(e) => onUpdate({ default: e.target.value || undefined })}
          placeholder="Select a default option value..."
        />
      </div>
    </div>
  );
}

function FileOptions({
  field,
  onUpdate,
  index,
}: TypeSpecificOptionsProps & { field: Extract<HelperManifestInput, { type: 'file' }> }) {
  const accept = field.accept || [];

  return (
    <div className="space-y-4 border-t pt-4">
      <div className="space-y-2">
        <Label htmlFor={`field-${index}-accept`}>Accepted File Types</Label>
        <Input
          id={`field-${index}-accept`}
          value={accept.join(', ')}
          onChange={(e) =>
            onUpdate({
              accept: e.target.value
                .split(',')
                .map((s) => s.trim())
                .filter(Boolean),
            })
          }
          placeholder="image/*, .pdf, application/json"
        />
        <p className="text-xs text-muted-foreground">
          Comma-separated MIME types or file extensions
        </p>
      </div>

      <div className="space-y-2">
        <Label htmlFor={`field-${index}-max-size`}>Max Size (MB)</Label>
        <Input
          id={`field-${index}-max-size`}
          type="number"
          min={1}
          max={512}
          value={field.max_size_mb ?? 25}
          onChange={(e) => onUpdate({ max_size_mb: Number(e.target.value) || 25 })}
        />
      </div>
    </div>
  );
}

function JsonOptions({
  field,
  onUpdate,
  index,
}: TypeSpecificOptionsProps & { field: Extract<HelperManifestInput, { type: 'json' }> }) {
  return (
    <div className="space-y-4 border-t pt-4">
      <div className="space-y-2">
        <Label htmlFor={`field-${index}-schema-ref`}>JSON Schema URL (optional)</Label>
        <Input
          id={`field-${index}-schema-ref`}
          type="url"
          value={field.schema_ref || ''}
          onChange={(e) => onUpdate({ schema_ref: e.target.value || undefined })}
          placeholder="https://example.com/schema.json"
        />
        <p className="text-xs text-muted-foreground">
          URL to a JSON Schema for validation
        </p>
      </div>
    </div>
  );
}

