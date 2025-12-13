'use client';

import { useState, useCallback } from 'react';
import {
  Alert,
  AlertDescription,
  AlertTitle,
  Badge,
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  Separator,
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
} from '@ac/ui';
import {
  AlertCircle,
  CheckCircle2,
  Clock,
  Loader2,
  Play,
  XCircle,
} from 'lucide-react';
import type { HelperManifestInput as HelperManifest } from '@ac/types';
import type { HelperManifestInput } from '@ac/api-client';

import { ManifestForm } from '@/features/manifest-form';

/**
 * Test Sandbox
 *
 * Provides an inline runner for testing helpers during development.
 * Allows builders to test their helper with mock inputs before publishing.
 */

interface TestSandboxProps {
  manifest: Partial<HelperManifest>;
}

type TestStatus = 'idle' | 'running' | 'succeeded' | 'failed';

interface TestResult {
  status: TestStatus;
  outputs: Record<string, unknown>;
  duration?: number;
  error?: string;
  timestamp: string;
}

export function TestSandbox({ manifest }: TestSandboxProps) {
  const [testStatus, setTestStatus] = useState<TestStatus>('idle');
  const [testResult, setTestResult] = useState<TestResult | null>(null);
  const [inputValues, setInputValues] = useState<Record<string, unknown>>({});

  const inputs = (manifest.inputs || []) as HelperManifestInput[];

  const runTest = useCallback(async () => {
    setTestStatus('running');
    const startTime = Date.now();

    try {
      // Simulate a test run (in production, this would call the actual run API)
      await new Promise((resolve) => setTimeout(resolve, 1500 + Math.random() * 1000));

      // Generate mock outputs based on manifest outputs
      const mockOutputs: Record<string, unknown> = {};
      manifest.outputs?.forEach((output) => {
        switch (output.type) {
          case 'string':
            mockOutputs[output.name] = `Sample output for ${output.name}`;
            break;
          case 'number':
            mockOutputs[output.name] = Math.floor(Math.random() * 100);
            break;
          case 'boolean':
            mockOutputs[output.name] = Math.random() > 0.5;
            break;
          case 'json':
            mockOutputs[output.name] = { sample: 'data', timestamp: new Date().toISOString() };
            break;
          case 'file':
            mockOutputs[output.name] = { filename: 'result.pdf', size: 12345 };
            break;
        }
      });

      // If no outputs defined, add a default success message
      if (Object.keys(mockOutputs).length === 0) {
        mockOutputs.result = 'Test completed successfully';
      }

      setTestResult({
        status: 'succeeded',
        outputs: mockOutputs,
        duration: Date.now() - startTime,
        timestamp: new Date().toISOString(),
      });
      setTestStatus('succeeded');
    } catch (error) {
      setTestResult({
        status: 'failed',
        outputs: {},
        duration: Date.now() - startTime,
        error: error instanceof Error ? error.message : 'Unknown error',
        timestamp: new Date().toISOString(),
      });
      setTestStatus('failed');
    }
  }, [manifest.outputs]);

  const handleInputChange = useCallback((name: string, value: unknown) => {
    setInputValues((prev) => ({ ...prev, [name]: value }));
  }, []);

  const handleSubmit = useCallback(
    (values: Record<string, unknown>) => {
      setInputValues(values);
      runTest();
    },
    [runTest]
  );

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-xl font-semibold">Test Sandbox</h2>
        <p className="text-muted-foreground">
          Test your helper with sample inputs before publishing.
        </p>
      </div>

      <Tabs defaultValue="inputs" className="w-full">
        <TabsList>
          <TabsTrigger value="inputs">Inputs</TabsTrigger>
          <TabsTrigger value="results" disabled={!testResult}>
            Results
            {testResult && (
              <Badge
                variant={testResult.status === 'succeeded' ? 'outline' : 'destructive'}
                className="ml-2 h-5"
              >
                {testResult.status === 'succeeded' ? (
                  <CheckCircle2 className="h-3 w-3" />
                ) : (
                  <XCircle className="h-3 w-3" />
                )}
              </Badge>
            )}
          </TabsTrigger>
        </TabsList>

        <TabsContent value="inputs" className="mt-6">
          <Card>
            <CardHeader>
              <CardTitle className="text-base">Test Inputs</CardTitle>
              <CardDescription>
                {inputs.length > 0
                  ? 'Fill in the form below to test your helper.'
                  : 'No inputs defined. Your helper will run without any input data.'}
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-6">
              {inputs.length > 0 ? (
                <TestInputForm inputs={inputs} onSubmit={handleSubmit} isRunning={testStatus === 'running'} />
              ) : (
                <div className="flex justify-center py-8">
                  <Button
                    size="lg"
                    onClick={runTest}
                    disabled={testStatus === 'running'}
                  >
                    {testStatus === 'running' ? (
                      <>
                        <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                        Running...
                      </>
                    ) : (
                      <>
                        <Play className="h-4 w-4 mr-2" />
                        Run Test
                      </>
                    )}
                  </Button>
                </div>
              )}
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="results" className="mt-6">
          {testResult && <TestResultView result={testResult} />}
        </TabsContent>
      </Tabs>
    </div>
  );
}

// ============================================================================
// Test Input Form
// ============================================================================

interface TestInputFormProps {
  inputs: HelperManifestInput[];
  onSubmit: (values: Record<string, unknown>) => void;
  isRunning: boolean;
}

function TestInputForm({ inputs, onSubmit, isRunning }: TestInputFormProps) {
  const [values, setValues] = useState<Record<string, unknown>>({});

  const handleChange = (name: string, value: unknown) => {
    setValues((prev) => ({ ...prev, [name]: value }));
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    onSubmit(values);
  };

  return (
    <form onSubmit={handleSubmit} className="space-y-6">
      {inputs.map((input) => (
        <div key={input.name} className="space-y-2">
          <label htmlFor={input.name} className="block text-sm font-medium">
            {input.label || input.name}
            {input.required !== false && <span className="text-destructive"> *</span>}
          </label>
          {input.description && (
            <p className="text-xs text-muted-foreground">{input.description}</p>
          )}
          <TestInputField input={input} value={values[input.name]} onChange={handleChange} />
        </div>
      ))}

      <Separator />

      <div className="flex justify-end">
        <Button type="submit" disabled={isRunning} size="lg">
          {isRunning ? (
            <>
              <Loader2 className="h-4 w-4 mr-2 animate-spin" />
              Running...
            </>
          ) : (
            <>
              <Play className="h-4 w-4 mr-2" />
              Run Test
            </>
          )}
        </Button>
      </div>
    </form>
  );
}

// ============================================================================
// Test Input Field
// ============================================================================

interface TestInputFieldProps {
  input: HelperManifestInput;
  value: unknown;
  onChange: (name: string, value: unknown) => void;
}

function TestInputField({ input, value, onChange }: TestInputFieldProps) {
  switch (input.type) {
    case 'string':
      if (input.multiline) {
        return (
          <textarea
            id={input.name}
            value={(value as string) || ''}
            onChange={(e) => onChange(input.name, e.target.value)}
            placeholder={input.ui?.placeholder}
            rows={4}
            className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
          />
        );
      }
      return (
        <input
          type="text"
          id={input.name}
          value={(value as string) || ''}
          onChange={(e) => onChange(input.name, e.target.value)}
          placeholder={input.ui?.placeholder}
          className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
        />
      );

    case 'number':
      return (
        <input
          type="number"
          id={input.name}
          value={(value as number) ?? ''}
          onChange={(e) => onChange(input.name, e.target.value ? Number(e.target.value) : undefined)}
          min={input.min}
          max={input.max}
          step={input.step}
          placeholder={input.ui?.placeholder}
          className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
        />
      );

    case 'boolean':
      return (
        <div className="flex items-center gap-2">
          <input
            type="checkbox"
            id={input.name}
            checked={(value as boolean) || false}
            onChange={(e) => onChange(input.name, e.target.checked)}
            className="h-4 w-4 rounded border-input"
          />
          <label htmlFor={input.name} className="text-sm">
            {input.label || input.name}
          </label>
        </div>
      );

    case 'enum':
      return (
        <select
          id={input.name}
          value={(value as string) || ''}
          onChange={(e) => onChange(input.name, e.target.value)}
          className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
        >
          <option value="">Select an option...</option>
          {input.options?.map((opt) => (
            <option key={opt.value} value={opt.value}>
              {opt.label || opt.value}
            </option>
          ))}
        </select>
      );

    case 'file':
      return (
        <input
          type="file"
          id={input.name}
          accept={input.accept?.join(',')}
          onChange={(e) => onChange(input.name, e.target.files?.[0])}
          className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
        />
      );

    case 'json':
      return (
        <textarea
          id={input.name}
          value={(value as string) || ''}
          onChange={(e) => onChange(input.name, e.target.value)}
          placeholder='{"key": "value"}'
          rows={4}
          className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm font-mono"
        />
      );

    default:
      return null;
  }
}

// ============================================================================
// Test Result View
// ============================================================================

interface TestResultViewProps {
  result: TestResult;
}

function TestResultView({ result }: TestResultViewProps) {
  return (
    <div className="space-y-4">
      {/* Status Alert */}
      {result.status === 'succeeded' ? (
        <Alert className="border-green-500/50 bg-green-500/10">
          <CheckCircle2 className="h-4 w-4 text-green-500" />
          <AlertTitle className="text-green-600">Test Passed</AlertTitle>
          <AlertDescription className="text-green-600/80">
            Your helper completed successfully in {result.duration}ms.
          </AlertDescription>
        </Alert>
      ) : (
        <Alert variant="destructive">
          <XCircle className="h-4 w-4" />
          <AlertTitle>Test Failed</AlertTitle>
          <AlertDescription>{result.error || 'Unknown error'}</AlertDescription>
        </Alert>
      )}

      {/* Metadata */}
      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="text-sm">Run Details</CardTitle>
        </CardHeader>
        <CardContent>
          <dl className="grid gap-2 text-sm">
            <div className="flex justify-between">
              <dt className="text-muted-foreground">Status</dt>
              <dd>
                <Badge
                  variant={result.status === 'succeeded' ? 'outline' : 'destructive'}
                  className="capitalize"
                >
                  {result.status}
                </Badge>
              </dd>
            </div>
            <div className="flex justify-between">
              <dt className="text-muted-foreground">Duration</dt>
              <dd className="flex items-center gap-1">
                <Clock className="h-3 w-3" />
                {result.duration}ms
              </dd>
            </div>
            <div className="flex justify-between">
              <dt className="text-muted-foreground">Timestamp</dt>
              <dd>{new Date(result.timestamp).toLocaleString()}</dd>
            </div>
          </dl>
        </CardContent>
      </Card>

      {/* Outputs */}
      {Object.keys(result.outputs).length > 0 && (
        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="text-sm">Outputs</CardTitle>
          </CardHeader>
          <CardContent>
            <pre className="overflow-auto rounded-lg bg-muted p-4 text-xs">
              {JSON.stringify(result.outputs, null, 2)}
            </pre>
          </CardContent>
        </Card>
      )}
    </div>
  );
}

