/*
 * Console helper runner
 *
 * This client component renders a manifest-driven form, simulates a run (for now),
 * and displays structured outputs using the helper's declared manifest outputs.
 *
 * When the real /runs API is ready, replace the simulateRun function with a call to the backend.
 */

'use client';

import { useMemo, useState } from 'react';
import type { HelperManifestOutput } from '@ac/types';
import { Button, cn } from '@ac/ui/src';
import type { ConsoleHelper } from '../../data/mock-helpers';

type RunStatus = 'idle' | 'running' | 'succeeded' | 'failed';

interface RunResult {
  runId: string;
  startedAt: string;
  finishedAt: string;
  durationMs: number;
  outputs: Record<string, unknown>;
  receiptUrl: string;
  error?: string;
}

interface HelperRunnerProps {
  helper: ConsoleHelper;
}

export default function HelperRunner({ helper }: HelperRunnerProps) {
  const [formValues, setFormValues] = useState<Record<string, unknown>>(() => getInitialValues(helper));
  const [status, setStatus] = useState<RunStatus>('idle');
  const [result, setResult] = useState<RunResult | null>(null);
  const [error, setError] = useState<string | null>(null);

  const priceLabel = useMemo(() => {
    const amount = helper.manifest.pricing?.model === 'per_run' ? helper.manifest.pricing.amount_minor : undefined;
    if (!amount) return 'Custom pricing';
    return `$${(amount / 100).toFixed(2)} per run`;
  }, [helper.manifest.pricing]);

  const handleInputChange = (name: string, value: unknown) => {
    setFormValues((prev) => ({ ...prev, [name]: value }));
  };

  const handleSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setStatus('running');
    setError(null);
    setResult(null);

    try {
      const run = await simulateRun(helper, formValues);
      setResult(run);
      setStatus(run.error ? 'failed' : 'succeeded');
      if (run.error) {
        setError(run.error);
      }
    } catch (err) {
      setStatus('failed');
      setError((err as Error).message);
    }
  };

  return (
    <div className="grid gap-8 lg:grid-cols-[minmax(0,4fr)_minmax(0,3fr)]">
      <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
        <header className="flex items-center justify-between">
          <div>
            <p className="text-xs uppercase tracking-widest text-slate-400">Inputs</p>
            <h3 className="text-xl font-semibold text-slate-900">Manifest-driven form</h3>
            <p className="text-sm text-slate-500">
              Fields below are generated from the helper manifest. Any change in the manifest automatically reflects in
              the Console Runner.
            </p>
          </div>
          <span className="rounded-full border border-slate-200 px-3 py-1 text-xs font-semibold uppercase tracking-widest text-slate-500">
            {priceLabel}
          </span>
        </header>
        <form className="mt-6 space-y-6" onSubmit={handleSubmit}>
          {helper.manifest.inputs.map((input) => (
            <FormField
              key={input.name}
              field={input}
              value={formValues[input.name]}
              onChange={(value) => handleInputChange(input.name, value)}
            />
          ))}
          <div className="flex items-center justify-between pt-4">
            <div className="text-xs text-slate-500">
              Runs on surface: <span className="font-semibold text-slate-900">Console</span>
            </div>
            <Button type="submit" disabled={status === 'running'}>
              {status === 'running' ? 'Running…' : 'Run helper'}
            </Button>
          </div>
        </form>
      </section>

      <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
        <header className="flex items-center justify-between">
          <div>
            <p className="text-xs uppercase tracking-widest text-slate-400">Result</p>
            <h3 className="text-xl font-semibold text-slate-900">Live preview</h3>
          </div>
          <StatusPill status={status} />
        </header>
        <div className="mt-6 space-y-6">
          {result && (
            <>
              <div className="rounded-xl border border-slate-100 bg-slate-50/80 p-4 text-sm text-slate-600">
                <p>
                  Run ID: <span className="font-semibold text-slate-900">{result.runId}</span>
                </p>
                <p>
                  Duration:{' '}
                  <span className="font-semibold text-slate-900">
                    {(result.durationMs / 1000).toFixed(1)} seconds
                  </span>
                </p>
                {result.receiptUrl && (
                  <a
                    className="mt-2 inline-flex items-center text-sm font-semibold text-blue-600 hover:text-blue-700"
                    href={result.receiptUrl}
                    target="_blank"
                    rel="noreferrer"
                  >
                    View receipt →
                  </a>
                )}
              </div>
              <ResultViewer outputs={helper.manifest.outputs} values={result.outputs} />
            </>
          )}
          {!result && status === 'idle' && (
            <p className="text-sm text-slate-500">
              Submit the form to run the helper. Outputs will render automatically using the manifest contract.
            </p>
          )}
          {status === 'failed' && error && (
            <div className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700">{error}</div>
          )}
        </div>
      </section>
    </div>
  );
}

interface FormFieldProps {
  field: ConsoleHelper['manifest']['inputs'][number];
  value: unknown;
  onChange: (value: unknown) => void;
}

function FormField({ field, value, onChange }: FormFieldProps) {
  const required = field.required ?? true;
  const label = field.label ?? field.name;

  switch (field.type) {
    case 'string':
      if (field.multiline) {
        return (
          <FieldWrapper field={field} label={label} required={required}>
            <textarea
              className="min-h-[96px] w-full rounded-lg border border-slate-200 px-3 py-2 text-sm shadow-sm focus:border-black focus:outline-none"
              value={typeof value === 'string' ? value : ''}
              placeholder={field.ui?.placeholder}
              maxLength={field.max_length}
              onChange={(event) => onChange(event.target.value)}
            />
          </FieldWrapper>
        );
      }
      return (
        <FieldWrapper field={field} label={label} required={required}>
          <input
            type="text"
            className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm shadow-sm focus:border-black focus:outline-none"
            value={typeof value === 'string' ? value : ''}
            placeholder={field.ui?.placeholder}
            onChange={(event) => onChange(event.target.value)}
          />
        </FieldWrapper>
      );
    case 'number':
      return (
        <FieldWrapper field={field} label={label} required={required}>
          <input
            type="number"
            className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm shadow-sm focus:border-black focus:outline-none"
            value={typeof value === 'number' ? value : ''}
            onChange={(event) => onChange(event.target.value ? Number(event.target.value) : '')}
          />
        </FieldWrapper>
      );
    case 'boolean':
      return (
        <FieldWrapper field={field} label={label} required={required}>
          <label className="flex items-center gap-3 text-sm text-slate-600">
            <input
              type="checkbox"
              checked={value === true}
              onChange={(event) => onChange(event.target.checked)}
              className="h-4 w-4 rounded border-slate-300 text-black focus:ring-black"
            />
            {field.description}
          </label>
        </FieldWrapper>
      );
    case 'enum':
      return (
        <FieldWrapper field={field} label={label} required={required}>
          <select
            className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm shadow-sm focus:border-black focus:outline-none"
            value={typeof value === 'string' ? value : field.default ?? ''}
            onChange={(event) => onChange(event.target.value)}
          >
            <option value="" disabled>
              Select an option
            </option>
            {field.options?.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label ?? option.value}
              </option>
            ))}
          </select>
        </FieldWrapper>
      );
    case 'file':
      return (
        <FieldWrapper field={field} label={label} required={required}>
          <input
            type="file"
            accept={field.accept?.join(',')}
            className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm shadow-sm focus:border-black focus:outline-none file:mr-4 file:rounded-md file:border-0 file:bg-black file:px-4 file:py-2 file:text-sm file:font-semibold file:text-white"
            onChange={(event) => onChange(event.target.files?.[0] ?? null)}
          />
          {value instanceof File && (
            <p className="mt-1 text-xs text-slate-500">Selected: {value.name}</p>
          )}
        </FieldWrapper>
      );
    case 'json':
      return (
        <FieldWrapper field={field} label={label} required={required}>
          <textarea
            className="min-h-[120px] w-full rounded-lg border border-slate-200 px-3 py-2 text-sm font-mono text-slate-700 shadow-sm focus:border-black focus:outline-none"
            value={typeof value === 'string' ? value : JSON.stringify(value ?? {}, null, 2)}
            onChange={(event) => onChange(event.target.value)}
          />
          {field.schema_ref && (
            <p className="mt-1 text-xs text-blue-600">
              Schema reference:{' '}
              <a className="underline" href={field.schema_ref} target="_blank" rel="noreferrer">
                {field.schema_ref}
              </a>
            </p>
          )}
        </FieldWrapper>
      );
    default:
      return null;
  }
}

interface FieldWrapperProps {
  field: ConsoleHelper['manifest']['inputs'][number];
  label: string;
  required: boolean;
  children: React.ReactNode;
}

function FieldWrapper({ field, label, required, children }: FieldWrapperProps) {
  return (
    <div className="space-y-2">
      <div className="flex items-center gap-2">
        <label className="text-sm font-semibold text-slate-800">{label}</label>
        {required && <span className="text-xs uppercase tracking-widest text-red-500">Required</span>}
      </div>
      {children}
      {field.description && <p className="text-xs text-slate-500">{field.description}</p>}
      {field.ui?.helper_text && <p className="text-xs text-slate-400">{field.ui.helper_text}</p>}
    </div>
  );
}

function StatusPill({ status }: { status: RunStatus }) {
  const mapping: Record<RunStatus, { label: string; className: string }> = {
    idle: { label: 'Idle', className: 'bg-slate-100 text-slate-700' },
    running: { label: 'Running', className: 'bg-blue-100 text-blue-700' },
    succeeded: { label: 'Succeeded', className: 'bg-emerald-100 text-emerald-700' },
    failed: { label: 'Failed', className: 'bg-red-100 text-red-700' },
  };
  const { label, className } = mapping[status];
  return (
    <span className={cn('rounded-full px-3 py-1 text-xs font-semibold', className)} aria-live="polite">
      {label}
    </span>
  );
}

interface ResultViewerProps {
  outputs: HelperManifestOutput[];
  values: Record<string, unknown>;
}

function ResultViewer({ outputs, values }: ResultViewerProps) {
  if (outputs.length === 0) {
    return <p className="text-sm text-slate-500">This helper does not expose outputs in its manifest.</p>;
  }

  return (
    <div className="space-y-4">
      {outputs.map((output) => (
        <div key={output.name} className="rounded-xl border border-slate-100 p-4">
          <p className="text-xs uppercase tracking-widest text-slate-400">{output.label ?? output.name}</p>
          <OutputValue output={output} value={values[output.name]} />
          {output.description && <p className="mt-1 text-xs text-slate-400">{output.description}</p>}
        </div>
      ))}
    </div>
  );
}

function OutputValue({ output, value }: { output: HelperManifestOutput; value: unknown }) {
  switch (output.type) {
    case 'string':
      return <p className="text-lg font-semibold text-slate-900">{value ?? '—'}</p>;
    case 'number':
      return (
        <p className="text-lg font-semibold text-slate-900">
          {typeof value === 'number' ? value.toLocaleString(undefined, { maximumFractionDigits: 2 }) : '—'}
        </p>
      );
    case 'boolean':
      return (
        <span
          className={cn(
            'inline-flex items-center rounded-full px-3 py-1 text-xs font-semibold',
            value ? 'bg-emerald-100 text-emerald-700' : 'bg-slate-100 text-slate-500',
          )}
        >
          {value ? 'True' : 'False'}
        </span>
      );
    case 'file':
      if (typeof value === 'string') {
        return (
          <a className="text-sm font-semibold text-blue-600 hover:text-blue-700" href={value} target="_blank" rel="noreferrer">
            Download file →
          </a>
        );
      }
      return <p className="text-sm text-slate-500">File will be available once run completes.</p>;
    case 'json':
      return (
        <pre className="mt-2 max-h-64 overflow-auto rounded-md bg-slate-900/90 p-3 text-xs text-slate-100">
          {JSON.stringify(value ?? {}, null, 2)}
        </pre>
      );
    default:
      return null;
  }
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
      case 'json':
        initial[input.name] = '';
        break;
      case 'file':
        initial[input.name] = null;
        break;
      default:
        initial[input.name] = '';
    }
  });
  return initial;
}

async function simulateRun(helper: ConsoleHelper, values: Record<string, unknown>): Promise<RunResult> {
  // Simulate latency
  const startedAt = new Date();
  await new Promise((resolve) => setTimeout(resolve, 1200));
  const finishedAt = new Date();
  const outputs: Record<string, unknown> = {};

  helper.manifest.outputs.forEach((output) => {
    switch (output.type) {
      case 'string':
        outputs[output.name] = generateStringOutput(output.name, values);
        break;
      case 'number':
        outputs[output.name] = Number((Math.random() * 1000 + 10).toFixed(2));
        break;
      case 'boolean':
        outputs[output.name] = Math.random() > 0.5;
        break;
      case 'file':
        outputs[output.name] = 'https://example.com/receipt.pdf';
        break;
      case 'json':
        outputs[output.name] = generateJsonOutput(values);
        break;
      default:
        outputs[output.name] = 'N/A';
    }
  });

  return {
    runId: `run_${Math.random().toString(36).slice(2, 10)}`,
    startedAt: startedAt.toISOString(),
    finishedAt: finishedAt.toISOString(),
    durationMs: finishedAt.getTime() - startedAt.getTime(),
    outputs,
    receiptUrl: 'https://example.com/receipt.pdf',
  };
}

function generateStringOutput(name: string, values: Record<string, unknown>) {
  if (name === 'draft_bill_id') {
    return `BILL-${Math.floor(Math.random() * 9000 + 1000)}`;
  }
  if (name === 'vendor_name' && typeof values.vendor_name === 'string') {
    return values.vendor_name;
  }
  return `Sample ${name}`;
}

function generateJsonOutput(values: Record<string, unknown>) {
  return {
    rows: [
      { description: 'Service fee', quantity: 1, unit_price: 500 },
      { description: 'Usage charges', quantity: 3, unit_price: 120 },
    ],
    vendor: values.vendor_name ?? 'Unknown Vendor',
  };
}


