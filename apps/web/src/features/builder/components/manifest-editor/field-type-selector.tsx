'use client';

import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@ac/ui';
import {
  Type,
  Hash,
  ToggleLeft,
  List,
  FileText,
  Code,
  type LucideIcon,
} from 'lucide-react';

/**
 * Field Type Selector
 *
 * Provides a visual selector for manifest input/output field types.
 */

export type FieldType = 'string' | 'number' | 'boolean' | 'enum' | 'file' | 'json';

interface FieldTypeOption {
  value: FieldType;
  label: string;
  description: string;
  icon: LucideIcon;
}

const FIELD_TYPES: FieldTypeOption[] = [
  {
    value: 'string',
    label: 'Text',
    description: 'Single or multi-line text input',
    icon: Type,
  },
  {
    value: 'number',
    label: 'Number',
    description: 'Numeric value with optional range',
    icon: Hash,
  },
  {
    value: 'boolean',
    label: 'Boolean',
    description: 'True/false toggle',
    icon: ToggleLeft,
  },
  {
    value: 'enum',
    label: 'Select',
    description: 'Choose from predefined options',
    icon: List,
  },
  {
    value: 'file',
    label: 'File',
    description: 'File upload with type restrictions',
    icon: FileText,
  },
  {
    value: 'json',
    label: 'JSON',
    description: 'Structured JSON data',
    icon: Code,
  },
];

interface FieldTypeSelectorProps {
  value: FieldType;
  onChange: (type: FieldType) => void;
  disabled?: boolean;
}

export function FieldTypeSelector({
  value,
  onChange,
  disabled,
}: FieldTypeSelectorProps) {
  const selectedType = FIELD_TYPES.find((t) => t.value === value);

  return (
    <Select value={value} onValueChange={(v) => onChange(v as FieldType)} disabled={disabled}>
      <SelectTrigger className="w-[180px]">
        <SelectValue>
          {selectedType && (
            <div className="flex items-center gap-2">
              <selectedType.icon className="h-4 w-4 text-muted-foreground" />
              <span>{selectedType.label}</span>
            </div>
          )}
        </SelectValue>
      </SelectTrigger>
      <SelectContent>
        {FIELD_TYPES.map((type) => (
          <SelectItem key={type.value} value={type.value}>
            <div className="flex items-center gap-2">
              <type.icon className="h-4 w-4 text-muted-foreground" />
              <div>
                <div className="font-medium">{type.label}</div>
                <div className="text-xs text-muted-foreground">
                  {type.description}
                </div>
              </div>
            </div>
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

export function getFieldTypeIcon(type: FieldType): LucideIcon {
  const option = FIELD_TYPES.find((t) => t.value === type);
  return option?.icon ?? Type;
}

export function getFieldTypeLabel(type: FieldType): string {
  const option = FIELD_TYPES.find((t) => t.value === type);
  return option?.label ?? 'Unknown';
}


