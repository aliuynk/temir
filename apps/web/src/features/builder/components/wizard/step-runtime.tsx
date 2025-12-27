'use client';

import {
  Alert,
  AlertDescription,
  Badge,
  Button,
  Card,
  CardContent,
  Input,
  Label,
  RadioGroup,
  RadioGroupItem,
  Separator,
  Switch,
  Textarea,
} from '@temir/ui';
import {
  AlertCircle,
  CheckCircle2,
  Clock,
  ExternalLink,
  Globe,
  HelpCircle,
  Lock,
  Server,
  Shield,
  Webhook,
  Zap,
} from 'lucide-react';
import { useEffect, useState } from 'react';

import { useBuilderStore } from '@/stores/builder-store';

/**
 * Step: Runtime Configuration
 *
 * Configure how the helper executes:
 * - L1: External Webhook (n8n, Make, Zapier, OpenAI, custom)
 * - L2: Native Container (Coming Soon)
 * - L3: Trusted Container with Attestation (Coming Soon)
 */

type ExecutionLevel = 'L1' | 'L2' | 'L3';

interface WebhookConfig {
  url: string;
  timeout_ms: number;
  hmac_secret_ref?: string;
  headers?: Record<string, string>;
}

interface HostRequirements {
  level: ExecutionLevel;
  webhook?: WebhookConfig;
  container?: {
    image: string;
    profile?: string;
  };
}

const EXECUTION_LEVELS = [
  {
    value: 'L1' as const,
    label: 'External Webhook',
    icon: Webhook,
    description: 'Delegate execution to an external service like n8n, Make, Zapier, or OpenAI.',
    features: [
      'Connect to any HTTP webhook endpoint',
      'HMAC request signing for security',
      'Configurable timeout and headers',
      'Works with n8n, Make, Zapier, OpenAI, and more',
    ],
    status: 'available' as const,
  },
  {
    value: 'L2' as const,
    label: 'Native Container',
    icon: Server,
    description: 'Run your helper in a platform-managed container on Kubernetes.',
    features: [
      'Custom Docker images',
      'Isolated execution environment',
      'Resource profiles (CPU, memory)',
      'Automatic scaling',
    ],
    status: 'coming_soon' as const,
  },
  {
    value: 'L3' as const,
    label: 'Trusted Container',
    icon: Shield,
    description: 'Hardware-attested container execution for sensitive workloads.',
    features: [
      'TPM/SGX attestation',
      'Cryptographic execution proofs',
      'Compliance-ready audit trail',
      'For sensitive data processing',
    ],
    status: 'coming_soon' as const,
  },
];

const COMMON_WEBHOOKS = [
  {
    name: 'n8n',
    pattern: 'https://your-n8n.example.com/webhook/workflow-id',
    docs: 'https://docs.n8n.io/integrations/builtin/core-nodes/n8n-nodes-base.webhook/',
  },
  {
    name: 'Make (Integromat)',
    pattern: 'https://hook.make.com/xxx',
    docs: 'https://www.make.com/en/help/tools/webhooks',
  },
  {
    name: 'Zapier',
    pattern: 'https://hooks.zapier.com/hooks/catch/xxx/xxx/',
    docs: 'https://zapier.com/help/doc/how-get-started-webhooks-zapier',
  },
  {
    name: 'OpenAI Assistants',
    pattern: 'https://api.openai.com/v1/assistants/xxx/runs',
    docs: 'https://platform.openai.com/docs/assistants/overview',
  },
  {
    name: 'Custom Endpoint',
    pattern: 'https://your-api.example.com/webhook',
    docs: null,
  },
];

const TIMEOUT_PRESETS = [
  { value: 10000, label: '10 seconds', description: 'Fast operations' },
  { value: 30000, label: '30 seconds', description: 'Standard (recommended)' },
  { value: 60000, label: '1 minute', description: 'Complex operations' },
  { value: 120000, label: '2 minutes', description: 'Heavy processing' },
  { value: 300000, label: '5 minutes', description: 'Maximum allowed' },
];

export function StepRuntime() {
  const { draft, updateDraft, markStepComplete } = useBuilderStore();

  // Parse existing host_requirements or initialize defaults
  const hostRequirements: HostRequirements = (draft.host_requirements as HostRequirements) || {
    level: 'L1',
  };

  const [level, setLevel] = useState<ExecutionLevel>(hostRequirements.level || 'L1');
  const [webhookUrl, setWebhookUrl] = useState(hostRequirements.webhook?.url || '');
  const [timeout, setTimeout] = useState(hostRequirements.webhook?.timeout_ms || 30000);
  const [useHmac, setUseHmac] = useState(!!hostRequirements.webhook?.hmac_secret_ref);
  const [hmacSecretRef, setHmacSecretRef] = useState(
    hostRequirements.webhook?.hmac_secret_ref || '',
  );
  const [showAdvanced, setShowAdvanced] = useState(false);
  const [customHeaders, setCustomHeaders] = useState(
    hostRequirements.webhook?.headers
      ? Object.entries(hostRequirements.webhook.headers)
          .map(([k, v]) => `${k}: ${v}`)
          .join('\n')
      : '',
  );

  // URL validation
  const [urlError, setUrlError] = useState<string | null>(null);

  const validateUrl = (url: string): boolean => {
    if (!url) {
      setUrlError(null);
      return false;
    }

    try {
      const parsed = new URL(url);
      if (!['http:', 'https:'].includes(parsed.protocol)) {
        setUrlError('URL must use http or https protocol');
        return false;
      }
      if (
        parsed.protocol === 'http:' &&
        !parsed.hostname.match(/localhost|127\.0\.0\.1|\.local$/)
      ) {
        setUrlError('Non-localhost HTTP URLs are not secure. Use HTTPS for production.');
        return false;
      }
      setUrlError(null);
      return true;
    } catch {
      setUrlError('Invalid URL format');
      return false;
    }
  };

  // Parse custom headers
  const parseHeaders = (text: string): Record<string, string> => {
    const headers: Record<string, string> = {};
    text.split('\n').forEach((line) => {
      const match = line.match(/^([^:]+):\s*(.+)$/);
      if (!match) return;
      const key = match[1];
      const value = match[2];
      if (!key || !value) return;
      headers[key.trim()] = value.trim();
    });
    return headers;
  };

  // Update draft when values change
  useEffect(() => {
    const isValid = level === 'L1' ? validateUrl(webhookUrl) : false;

    const newHostRequirements: HostRequirements = {
      level,
    };

    if (level === 'L1' && webhookUrl) {
      newHostRequirements.webhook = {
        url: webhookUrl,
        timeout_ms: timeout,
      };

      if (useHmac && hmacSecretRef) {
        newHostRequirements.webhook.hmac_secret_ref = hmacSecretRef;
      }

      const headers = parseHeaders(customHeaders);
      if (Object.keys(headers).length > 0) {
        newHostRequirements.webhook.headers = headers;
      }
    }

    updateDraft({ host_requirements: newHostRequirements });

    // Mark step complete if L1 with valid URL, or L2/L3 (coming soon, auto-complete)
    if ((level === 'L1' && isValid && webhookUrl) || level === 'L2' || level === 'L3') {
      markStepComplete('runtime');
    }
  }, [
    level,
    webhookUrl,
    timeout,
    useHmac,
    hmacSecretRef,
    customHeaders,
    updateDraft,
    markStepComplete,
  ]);

  return (
    <div className="space-y-8">
      {/* Section Header */}
      <div>
        <h2 className="text-xl font-semibold">Runtime Configuration</h2>
        <p className="text-muted-foreground">
          Choose how your helper executes. This determines where the actual work happens when users
          run your helper.
        </p>
      </div>

      {/* Execution Level Selection */}
      <section className="space-y-4">
        <h3 className="text-lg font-medium">Execution Level</h3>

        <RadioGroup
          value={level}
          onValueChange={(value) => setLevel(value as ExecutionLevel)}
          className="grid gap-4"
        >
          {EXECUTION_LEVELS.map((option) => (
            <Card
              key={option.value}
              className={`relative cursor-pointer transition-all ${
                level === option.value
                  ? 'border-primary ring-1 ring-primary'
                  : option.status === 'coming_soon'
                    ? 'opacity-60'
                    : 'hover:border-primary/50'
              }`}
              onClick={() => {
                if (option.status === 'available') {
                  setLevel(option.value);
                }
              }}
            >
              <CardContent className="p-4">
                <div className="flex items-start gap-4">
                  <RadioGroupItem
                    value={option.value}
                    id={`level-${option.value}`}
                    disabled={option.status === 'coming_soon'}
                    className="mt-1"
                  />

                  <div className="flex-1 space-y-2">
                    <div className="flex items-center gap-2">
                      <option.icon className="h-5 w-5 text-primary" />
                      <Label
                        htmlFor={`level-${option.value}`}
                        className="text-base font-medium cursor-pointer"
                      >
                        {option.label}
                      </Label>
                      <Badge variant="outline" className="text-xs">
                        {option.value}
                      </Badge>
                      {option.status === 'coming_soon' && (
                        <Badge variant="secondary" className="text-xs">
                          Coming Soon
                        </Badge>
                      )}
                      {option.status === 'available' && level === option.value && (
                        <Badge className="text-xs bg-green-600">Selected</Badge>
                      )}
                    </div>

                    <p className="text-sm text-muted-foreground">{option.description}</p>

                    <ul className="grid grid-cols-2 gap-1 mt-2">
                      {option.features.map((feature, i) => (
                        <li
                          key={i}
                          className="flex items-center gap-1.5 text-xs text-muted-foreground"
                        >
                          <CheckCircle2 className="h-3 w-3 text-green-500" />
                          {feature}
                        </li>
                      ))}
                    </ul>
                  </div>
                </div>
              </CardContent>
            </Card>
          ))}
        </RadioGroup>
      </section>

      {/* L1 Webhook Configuration */}
      {level === 'L1' && (
        <>
          <Separator />

          <section className="space-y-6">
            <div>
              <h3 className="text-lg font-medium">Webhook Configuration</h3>
              <p className="text-sm text-muted-foreground">
                Configure the external webhook that will process helper runs.
              </p>
            </div>

            {/* Webhook URL */}
            <div className="space-y-3">
              <Label htmlFor="webhook-url">
                Webhook URL <span className="text-destructive">*</span>
              </Label>
              <Input
                id="webhook-url"
                type="url"
                value={webhookUrl}
                onChange={(e) => {
                  setWebhookUrl(e.target.value);
                  validateUrl(e.target.value);
                }}
                placeholder="https://your-n8n.example.com/webhook/workflow-id"
                className={urlError ? 'border-destructive' : ''}
              />
              {urlError && (
                <p className="text-sm text-destructive flex items-center gap-1">
                  <AlertCircle className="h-4 w-4" />
                  {urlError}
                </p>
              )}
              {webhookUrl && !urlError && (
                <p className="text-sm text-green-600 flex items-center gap-1">
                  <CheckCircle2 className="h-4 w-4" />
                  Valid webhook URL
                </p>
              )}
              <p className="text-xs text-muted-foreground">
                The full URL of your webhook endpoint. Must be HTTPS for production.
              </p>
            </div>

            {/* Common Webhooks */}
            <div className="space-y-2">
              <Label className="text-sm text-muted-foreground">Quick Templates</Label>
              <div className="flex flex-wrap gap-2">
                {COMMON_WEBHOOKS.map((webhook) => (
                  <Button
                    key={webhook.name}
                    variant="outline"
                    size="sm"
                    className="text-xs"
                    onClick={() => {
                      setWebhookUrl(webhook.pattern);
                      validateUrl(webhook.pattern);
                    }}
                  >
                    {webhook.name}
                    {webhook.docs && (
                      <a
                        href={webhook.docs}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="ml-1"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <ExternalLink className="h-3 w-3" />
                      </a>
                    )}
                  </Button>
                ))}
              </div>
            </div>

            {/* Timeout */}
            <div className="space-y-3">
              <Label htmlFor="timeout">Request Timeout</Label>
              <div className="flex flex-wrap gap-2">
                {TIMEOUT_PRESETS.map((preset) => (
                  <Button
                    key={preset.value}
                    variant={timeout === preset.value ? 'default' : 'outline'}
                    size="sm"
                    onClick={() => setTimeout(preset.value)}
                    className="text-xs"
                  >
                    <Clock className="h-3 w-3 mr-1" />
                    {preset.label}
                  </Button>
                ))}
              </div>
              <p className="text-xs text-muted-foreground">
                {TIMEOUT_PRESETS.find((p) => p.value === timeout)?.description ||
                  'How long to wait for the webhook to respond.'}
              </p>
            </div>

            {/* HMAC Signing */}
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <div className="space-y-0.5">
                  <Label htmlFor="use-hmac" className="flex items-center gap-2">
                    <Lock className="h-4 w-4" />
                    HMAC Request Signing
                  </Label>
                  <p className="text-xs text-muted-foreground">
                    Sign requests so your webhook can verify they came from Temir.
                  </p>
                </div>
                <Switch id="use-hmac" checked={useHmac} onCheckedChange={setUseHmac} />
              </div>

              {useHmac && (
                <div className="pl-6 space-y-2">
                  <Label htmlFor="hmac-secret-ref">Secret Reference Name</Label>
                  <Input
                    id="hmac-secret-ref"
                    value={hmacSecretRef}
                    onChange={(e) => setHmacSecretRef(e.target.value)}
                    placeholder="my-webhook-hmac-secret"
                  />
                  <p className="text-xs text-muted-foreground">
                    The name of the secret in your secrets store. The actual secret value should be
                    configured in your tenant's secrets management.
                  </p>
                </div>
              )}
            </div>

            {/* Advanced Options */}
            <div className="space-y-3">
              <Button
                variant="ghost"
                size="sm"
                onClick={() => setShowAdvanced(!showAdvanced)}
                className="text-muted-foreground"
              >
                <HelpCircle className="h-4 w-4 mr-2" />
                {showAdvanced ? 'Hide' : 'Show'} Advanced Options
              </Button>

              {showAdvanced && (
                <div className="space-y-4 pl-4 border-l-2 border-muted">
                  <div className="space-y-2">
                    <Label htmlFor="custom-headers">Custom Headers</Label>
                    <Textarea
                      id="custom-headers"
                      value={customHeaders}
                      onChange={(e) => setCustomHeaders(e.target.value)}
                      placeholder="X-Custom-Header: value&#10;Authorization: Bearer xxx"
                      rows={3}
                      className="font-mono text-xs"
                    />
                    <p className="text-xs text-muted-foreground">
                      One header per line in the format: Header-Name: value
                    </p>
                  </div>
                </div>
              )}
            </div>
          </section>

          {/* What Gets Sent */}
          <section className="space-y-4">
            <h3 className="text-lg font-medium">What Gets Sent to Your Webhook</h3>
            <Alert>
              <Zap className="h-4 w-4" />
              <AlertDescription>
                <p className="mb-2">
                  When a run is triggered, Temir will POST to your webhook with:
                </p>
                <pre className="bg-muted p-3 rounded-md text-xs overflow-x-auto mt-2">
                  {`{
  "helper": {
    "id": "your-helper-id",
    "version": "0.1.0"
  },
  "run_id": "run_abc123...",
  "install_id": "inst_xyz...",
  "tenant_id": "tenant_...",
  "surface": "api",
  "inputs": {
    // User-provided input values
  },
  "metadata": {}
}`}
                </pre>
                <p className="mt-2 text-xs">
                  Headers included: <code>X-Temir-Run-Id</code>, <code>X-Temir-Run-Token</code>,
                  <code>X-Temir-Signature</code> (if HMAC enabled), <code>Idempotency-Key</code>
                </p>
              </AlertDescription>
            </Alert>
          </section>
        </>
      )}

      {/* L2/L3 Coming Soon */}
      {(level === 'L2' || level === 'L3') && (
        <>
          <Separator />

          <Alert>
            <Globe className="h-4 w-4" />
            <AlertDescription>
              <p className="font-medium mb-2">
                {level === 'L2' ? 'Native Container' : 'Trusted Container'} execution is coming
                soon!
              </p>
              <p className="text-sm text-muted-foreground mb-4">
                {level === 'L2'
                  ? 'Run custom Docker containers on our platform-managed Kubernetes cluster. Define resource profiles, set up environment variables, and enjoy automatic scaling.'
                  : 'Hardware-attested container execution with TPM/SGX verification. Perfect for sensitive data processing with cryptographic proofs of execution.'}
              </p>
              <div className="flex gap-2">
                <Button variant="outline" size="sm" disabled>
                  Configure Container
                </Button>
                <Button variant="ghost" size="sm" asChild>
                  <a
                    href="https://docs.temir.ai/execution-levels"
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    Learn More
                    <ExternalLink className="h-3 w-3 ml-1" />
                  </a>
                </Button>
              </div>
            </AlertDescription>
          </Alert>

          <Card className="bg-muted/50">
            <CardContent className="p-6">
              <h4 className="font-medium mb-4">What's Coming</h4>
              <div className="grid md:grid-cols-2 gap-4">
                {level === 'L2' ? (
                  <>
                    <div className="flex items-start gap-3">
                      <Server className="h-5 w-5 text-primary mt-0.5" />
                      <div>
                        <p className="font-medium text-sm">Container Image Configuration</p>
                        <p className="text-xs text-muted-foreground">
                          Specify your Docker image from any container registry
                        </p>
                      </div>
                    </div>
                    <div className="flex items-start gap-3">
                      <Zap className="h-5 w-5 text-primary mt-0.5" />
                      <div>
                        <p className="font-medium text-sm">Resource Profiles</p>
                        <p className="text-xs text-muted-foreground">
                          Choose CPU, memory, and GPU configurations
                        </p>
                      </div>
                    </div>
                    <div className="flex items-start gap-3">
                      <Lock className="h-5 w-5 text-primary mt-0.5" />
                      <div>
                        <p className="font-medium text-sm">Secrets Injection</p>
                        <p className="text-xs text-muted-foreground">
                          Securely inject secrets into container environment
                        </p>
                      </div>
                    </div>
                    <div className="flex items-start gap-3">
                      <Globe className="h-5 w-5 text-primary mt-0.5" />
                      <div>
                        <p className="font-medium text-sm">Network Policies</p>
                        <p className="text-xs text-muted-foreground">
                          Configure egress rules and domain allowlists
                        </p>
                      </div>
                    </div>
                  </>
                ) : (
                  <>
                    <div className="flex items-start gap-3">
                      <Shield className="h-5 w-5 text-primary mt-0.5" />
                      <div>
                        <p className="font-medium text-sm">Hardware Attestation</p>
                        <p className="text-xs text-muted-foreground">
                          TPM and SGX-based execution verification
                        </p>
                      </div>
                    </div>
                    <div className="flex items-start gap-3">
                      <CheckCircle2 className="h-5 w-5 text-primary mt-0.5" />
                      <div>
                        <p className="font-medium text-sm">Cryptographic Receipts</p>
                        <p className="text-xs text-muted-foreground">
                          Verifiable proofs of what code executed
                        </p>
                      </div>
                    </div>
                    <div className="flex items-start gap-3">
                      <Lock className="h-5 w-5 text-primary mt-0.5" />
                      <div>
                        <p className="font-medium text-sm">Compliance Ready</p>
                        <p className="text-xs text-muted-foreground">
                          SOC 2, HIPAA, and GDPR compatible execution
                        </p>
                      </div>
                    </div>
                    <div className="flex items-start gap-3">
                      <Server className="h-5 w-5 text-primary mt-0.5" />
                      <div>
                        <p className="font-medium text-sm">Confidential Computing</p>
                        <p className="text-xs text-muted-foreground">
                          Data encrypted even during processing
                        </p>
                      </div>
                    </div>
                  </>
                )}
              </div>
            </CardContent>
          </Card>
        </>
      )}

      {/* Documentation Link */}
      <div className="text-center pt-4">
        <Button variant="link" asChild>
          <a
            href="https://docs.temir.ai/builder/runtime-configuration"
            target="_blank"
            rel="noopener noreferrer"
          >
            <HelpCircle className="h-4 w-4 mr-2" />
            Read the Runtime Configuration Guide
            <ExternalLink className="h-3 w-3 ml-1" />
          </a>
        </Button>
      </div>
    </div>
  );
}
