import { Badge, Button, Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle, Input, Label } from '@ac/ui';
import { useState } from 'react';
import type { ConsoleHelper } from '../../../data/mock-helpers';

interface ManifestFormProps {
  helper: ConsoleHelper;
  onSubmit: (values: Record<string, unknown>) => void;
  isRunning: boolean;
  priceLabel: string;
}

export function ManifestForm({ helper, onSubmit, isRunning, priceLabel }: ManifestFormProps) {
  const [values, setValues] = useState<Record<string, unknown>>(() => getInitialValues(helper));

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    onSubmit(values);
  };

  const handleChange = (name: string, value: unknown) => {
    setValues((prev) => ({ ...prev, [name]: value }));
  };

  return (
    <Card className="h-fit">
      <CardHeader className="flex flex-row items-start justify-between space-y-0 pb-2">
        <div className="space-y-1">
          <CardTitle className="text-base">Inputs</CardTitle>
          <CardDescription>
            Configure run parameters based on the manifest.
          </CardDescription>
        </div>
        <Badge variant="secondary" className="font-mono text-xs">
          {priceLabel}
        </Badge>
      </CardHeader>
      <CardContent>
        <form id="runner-form" onSubmit={handleSubmit} className="space-y-4">
          {helper.manifest.inputs.map((input) => (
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
            </div>
          ))}
        </form>
      </CardContent>
      <CardFooter className="border-t bg-muted/50 p-4">
        <Button type="submit" form="runner-form" className="w-full" disabled={isRunning}>
          {isRunning ? 'Running...' : 'Run Helper'}
        </Button>
      </CardFooter>
    </Card>
  );
}

function InputRenderer({ input, value, onChange }: { input: any; value: any; onChange: (v: any) => void }) {
  if (input.type === 'string') {
    if (input.multiline) {
      return (
        <textarea
          id={input.name}
          className="flex min-h-[80px] w-full rounded-md border border-input bg-background px-3 py-2 text-sm ring-offset-background placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50"
          value={value}
          onChange={(e) => onChange(e.target.value)}
          placeholder={input.ui?.placeholder}
        />
      );
    }
    return (
      <Input
        id={input.name}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={input.ui?.placeholder}
      />
    );
  }

  if (input.type === 'number') {
    return (
      <Input
        id={input.name}
        type="number"
        value={value}
        onChange={(e) => onChange(e.target.value ? Number(e.target.value) : '')}
      />
    );
  }

  if (input.type === 'boolean') {
    return (
      <div className="flex items-center space-x-2">
        <input
          type="checkbox"
          id={input.name}
          checked={!!value}
          onChange={(e) => onChange(e.target.checked)}
          className="h-4 w-4 rounded border-primary text-primary ring-offset-background focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
        />
        <Label htmlFor={input.name} className="font-normal">
          {value ? 'True' : 'False'}
        </Label>
      </div>
    );
  }

  if (input.type === 'enum') {
    return (
      <select
        id={input.name}
        className="flex h-10 w-full items-center justify-between rounded-md border border-input bg-background px-3 py-2 text-sm ring-offset-background placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-ring focus:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50"
        value={value}
        onChange={(e) => onChange(e.target.value)}
      >
        {input.options?.map((opt: any) => (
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
        value={typeof value === 'string' ? value : JSON.stringify(value, null, 2)}
        onChange={(e) => onChange(e.target.value)}
      />
    );
  }

  return null;
}

function getInitialValues(helper: ConsoleHelper): Record<string, unknown> {
  const initial: Record<string, unknown> = {};
  helper.manifest.inputs.forEach((input) => {
    switch (input.type) {
      case 'boolean':
        initial[input.name] = input.default ?? false;
        break;
      case 'enum':
        initial[input.name] = input.default ?? input.options?.[0]?.value ?? '';
        break;
      case 'number':
        initial[input.name] = 0;
        break;
      case 'string':
        initial[input.name] = '';
        break;
      case 'json':
        initial[input.name] = '{}';
        break;
      case 'file':
        initial[input.name] = null;
        break;
      default:
        break;
    }
  });
  return initial;
}

