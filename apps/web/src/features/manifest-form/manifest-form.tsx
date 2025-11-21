import { Badge, Button, Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle, Input, Label } from '@ac/ui';
import { useState } from 'react';
import type { HelperManifest } from '@ac/types';
import { buildInitialValuesFromManifest, serializeManifestInputs } from './utils';

type ManifestInput = HelperManifest['inputs'][number];

interface ManifestFormProps {
  inputs: ManifestInput[];
  onSubmit: (values: Record<string, unknown>) => void;
  isSubmitting?: boolean;
  defaultValues?: Record<string, unknown>;
  title?: string;
  description?: string;
  badgeText?: string;
  submitLabel?: string;
}

export function ManifestForm({
  inputs,
  onSubmit,
  isSubmitting = false,
  defaultValues,
  title = 'Inputs',
  description = 'Configure run parameters based on the manifest.',
  badgeText,
  submitLabel = 'Submit',
}: ManifestFormProps) {
  const [values, setValues] = useState<Record<string, unknown>>(
    () => buildInitialValuesFromManifest(inputs, defaultValues),
  );
  const [errors, setErrors] = useState<Record<string, string>>({});

  const handleChange = (name: string, value: unknown) => {
    setValues((prev) => ({ ...prev, [name]: value }));
  };

  const validate = (): boolean => {
    const nextErrors: Record<string, string> = {};

    inputs.forEach((input) => {
      const value = values[input.name];
      const isEmptyString = value === '' || value === undefined || value === null;

      if (input.required !== false) {
        if (input.type === 'boolean') {
          // booleans default to false, no required validation needed
        } else if (input.type === 'file') {
          if (!value) {
            nextErrors[input.name] = 'File is required.';
            return;
          }
        } else if (isEmptyString) {
          nextErrors[input.name] = 'This field is required.';
          return;
        }
      }

      if (input.type === 'number' && value !== '' && value !== undefined && value !== null) {
        const num = typeof value === 'number' ? value : Number(value);
        if (Number.isNaN(num)) {
          nextErrors[input.name] = 'Must be a number.';
          return;
        }
        if (input.min !== undefined && num < input.min) {
          nextErrors[input.name] = `Must be ≥ ${input.min}.`;
          return;
        }
        if (input.max !== undefined && num > input.max) {
          nextErrors[input.name] = `Must be ≤ ${input.max}.`;
          return;
        }
      }

      if (input.type === 'json' && typeof value === 'string' && value.trim()) {
        try {
          JSON.parse(value);
        } catch {
          nextErrors[input.name] = 'Must be valid JSON.';
          return;
        }
      }

      if (input.type === 'file' && value && typeof value === 'object' && 'size' in value) {
        const fileObj = value as { size: number; type?: string };
        if (input.max_size_mb && fileObj.size / (1024 * 1024) > input.max_size_mb) {
          nextErrors[input.name] = `File exceeds ${input.max_size_mb}MB.`;
          return;
        }
        if (input.accept && fileObj.type && !input.accept.includes(fileObj.type)) {
          nextErrors[input.name] = `File type ${fileObj.type} not allowed.`;
          return;
        }
      }
    });

    setErrors(nextErrors);
    return Object.keys(nextErrors).length === 0;
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!validate()) return;
    const serialized = serializeManifestInputs(values, inputs);
    onSubmit(serialized);
  };

  return (
    <Card className="h-fit">
      <CardHeader className="flex flex-row items-start justify-between space-y-0 pb-2">
        <div className="space-y-1">
          <CardTitle className="text-base">{title}</CardTitle>
          <CardDescription>{description}</CardDescription>
        </div>
        {badgeText && (
          <Badge variant="secondary" className="font-mono text-xs">
            {badgeText}
          </Badge>
        )}
      </CardHeader>
      <CardContent>
        <form id="manifest-form" onSubmit={handleSubmit} className="space-y-4">
          {inputs.map((input) => (
            <div key={input.name} className="space-y-2">
              <Label htmlFor={input.name} className="flex items-center gap-2">
                {input.label ?? input.name}
                {input.required !== false && <span className="text-destructive">*</span>}
              </Label>
              <InputRenderer
                input={input}
                value={values[input.name]}
                onChange={(v) => handleChange(input.name, v)}
              />
              {(input.description || input.ui?.helper_text) && (
                <p className="text-[0.8rem] text-muted-foreground">
                  {input.ui?.helper_text ?? input.description}
                </p>
              )}
              {errors[input.name] && (
                <p className="text-[0.8rem] text-destructive">{errors[input.name]}</p>
              )}
            </div>
          ))}
        </form>
      </CardContent>
      <CardFooter className="border-t bg-muted/50 p-4">
        <Button type="submit" form="manifest-form" className="w-full" disabled={isSubmitting}>
          {isSubmitting ? 'Running...' : submitLabel}
        </Button>
      </CardFooter>
    </Card>
  );
}

function InputRenderer({
  input,
  value,
  onChange,
}: {
  input: ManifestInput;
  value: unknown;
  onChange: (value: unknown) => void;
}) {
  if (input.type === 'string') {
    if (input.multiline) {
      return (
        <textarea
          id={input.name}
          className="flex min-h-[80px] w-full rounded-md border border-input bg-background px-3 py-2 text-sm ring-offset-background placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50"
          value={String(value ?? '')}
          onChange={(e) => onChange(e.target.value)}
          placeholder={input.ui?.placeholder}
          maxLength={input.max_length}
        />
      );
    }
    return (
      <Input
        id={input.name}
        value={String(value ?? '')}
        onChange={(e) => onChange(e.target.value)}
        placeholder={input.ui?.placeholder}
        maxLength={input.max_length}
      />
    );
  }

  if (input.type === 'number') {
    return (
      <Input
        id={input.name}
        type="number"
        value={value ?? ''}
        onChange={(e) => onChange(e.target.value === '' ? '' : Number(e.target.value))}
        min={input.min}
        max={input.max}
        step={input.step}
      />
    );
  }

  if (input.type === 'boolean') {
    return (
      <div className="flex items-center space-x-2">
        <input
          type="checkbox"
          id={input.name}
          checked={Boolean(value)}
          onChange={(e) => onChange(e.target.checked)}
          className="h-4 w-4 rounded border-primary text-primary ring-offset-background focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
        />
        <Label htmlFor={input.name} className="font-normal">
          {Boolean(value) ? 'True' : 'False'}
        </Label>
      </div>
    );
  }

  if (input.type === 'enum') {
    return (
      <select
        id={input.name}
        className="flex h-10 w-full items-center justify-between rounded-md border border-input bg-background px-3 py-2 text-sm ring-offset-background placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-ring focus:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50"
        value={String(value ?? '')}
        onChange={(e) => onChange(e.target.value)}
      >
        {input.options?.map((opt) => (
          <option key={opt.value} value={opt.value}>
            {opt.label ?? opt.value}
          </option>
        ))}
      </select>
    );
  }

  if (input.type === 'json') {
    return (
      <textarea
        id={input.name}
        className="flex min-h-[120px] w-full rounded-md border border-input bg-background px-3 py-2 text-sm font-mono ring-offset-background placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50"
        value={typeof value === 'string' ? value : JSON.stringify(value ?? {}, null, 2)}
        onChange={(e) => onChange(e.target.value)}
      />
    );
  }

  if (input.type === 'file') {
    const fileValue = value as File | { name: string } | null;
    return (
      <div className="space-y-2">
        <Input
          id={input.name}
          type="file"
          accept={input.accept?.join(',')}
          onChange={(e) => onChange(e.target.files?.[0] ?? null)}
        />
        {fileValue && 'name' in fileValue && (
          <p className="text-xs text-muted-foreground">Selected: {fileValue.name}</p>
        )}
      </div>
    );
  }

  return null;
}
