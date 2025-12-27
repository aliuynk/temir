'use client';

import type {
  HelperManifestInput,
  HelperManifestOutput,
  HelperManifestPricing,
} from '@temir/api-client';
import type { HelperManifestInput as HelperManifest } from '@temir/types';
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
} from '@temir/ui';
import {
  AlertCircle,
  AlertTriangle,
  Check,
  Code,
  DollarSign,
  ExternalLink,
  FileText,
  Loader2,
  Package,
  Rocket,
  Server,
  Shield,
  Webhook,
} from 'lucide-react';
import { useState } from 'react';

import { useBuilderStore } from '@/stores/builder-store';

import { useCreateHelper, useValidateManifest } from '../../hooks/use-builder';

/**
 * Step: Review
 *
 * Final review before publishing the helper.
 * Shows a summary and validation results.
 */

export function StepReview() {
  const { draft, isNewHelper, editingHelperId } = useBuilderStore();
  const [isPublishing, setIsPublishing] = useState(false);

  const validateMutation = useValidateManifest();
  const createMutation = useCreateHelper();

  const manifest = draft as Partial<HelperManifest>;
  const validation = validateMutation.data;

  const handleValidate = async () => {
    await validateMutation.mutateAsync(draft as Record<string, unknown>);
  };

  const handlePublish = async () => {
    setIsPublishing(true);
    try {
      // Create the helper
      await createMutation.mutateAsync({
        helperId: manifest.name || '',
        manifest: draft as HelperManifest,
        draft: false,
      });
      // TODO: Navigate to helper detail page
    } catch (error) {
      console.error('Failed to publish helper:', error);
    } finally {
      setIsPublishing(false);
    }
  };

  return (
    <div className="space-y-8">
      <div>
        <h2 className="text-xl font-semibold">Review & Publish</h2>
        <p className="text-muted-foreground">
          Review your helper configuration before publishing to the marketplace.
        </p>
      </div>

      <Tabs defaultValue="summary" className="w-full">
        <TabsList>
          <TabsTrigger value="summary">Summary</TabsTrigger>
          <TabsTrigger value="manifest">Manifest JSON</TabsTrigger>
        </TabsList>

        <TabsContent value="summary" className="space-y-6 mt-6">
          {/* Basic Info */}
          <Card>
            <CardHeader className="pb-3">
              <div className="flex items-center gap-3">
                <Package className="h-5 w-5 text-muted-foreground" />
                <div>
                  <CardTitle className="text-base">{manifest.name || 'Untitled Helper'}</CardTitle>
                  <CardDescription>v{manifest.version || '0.1.0'}</CardDescription>
                </div>
              </div>
            </CardHeader>
            <CardContent className="space-y-3">
              <p className="text-sm">{manifest.description || 'No description provided'}</p>

              <div className="flex flex-wrap gap-2">
                {manifest.surfaces?.map((surface) => (
                  <Badge key={surface} variant="secondary">
                    {surface}
                  </Badge>
                ))}
              </div>

              {manifest.categories && manifest.categories.length > 0 && (
                <div className="flex flex-wrap gap-2">
                  {manifest.categories.map((cat) => (
                    <Badge key={cat} variant="outline">
                      {cat}
                    </Badge>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>

          {/* Inputs & Outputs */}
          <div className="grid gap-4 md:grid-cols-2">
            <Card>
              <CardHeader className="pb-3">
                <CardTitle className="text-sm flex items-center gap-2">
                  <FileText className="h-4 w-4" />
                  Inputs ({manifest.inputs?.length || 0})
                </CardTitle>
              </CardHeader>
              <CardContent>
                {manifest.inputs && manifest.inputs.length > 0 ? (
                  <ul className="space-y-2">
                    {(manifest.inputs as HelperManifestInput[]).slice(0, 5).map((input) => (
                      <li key={input.name} className="flex items-center justify-between text-sm">
                        <span className="font-mono">{input.name}</span>
                        <Badge variant="outline" className="text-xs">
                          {input.type}
                        </Badge>
                      </li>
                    ))}
                    {manifest.inputs.length > 5 && (
                      <li className="text-sm text-muted-foreground">
                        +{manifest.inputs.length - 5} more...
                      </li>
                    )}
                  </ul>
                ) : (
                  <p className="text-sm text-muted-foreground">No inputs defined</p>
                )}
              </CardContent>
            </Card>

            <Card>
              <CardHeader className="pb-3">
                <CardTitle className="text-sm flex items-center gap-2">
                  <FileText className="h-4 w-4" />
                  Outputs ({manifest.outputs?.length || 0})
                </CardTitle>
              </CardHeader>
              <CardContent>
                {manifest.outputs && manifest.outputs.length > 0 ? (
                  <ul className="space-y-2">
                    {(manifest.outputs as HelperManifestOutput[]).slice(0, 5).map((output) => (
                      <li key={output.name} className="flex items-center justify-between text-sm">
                        <span className="font-mono">{output.name}</span>
                        <Badge variant="outline" className="text-xs">
                          {output.type}
                        </Badge>
                      </li>
                    ))}
                    {manifest.outputs.length > 5 && (
                      <li className="text-sm text-muted-foreground">
                        +{manifest.outputs.length - 5} more...
                      </li>
                    )}
                  </ul>
                ) : (
                  <p className="text-sm text-muted-foreground">No outputs defined</p>
                )}
              </CardContent>
            </Card>
          </div>

          {/* Pricing */}
          <Card>
            <CardHeader className="pb-3">
              <CardTitle className="text-sm flex items-center gap-2">
                <DollarSign className="h-4 w-4" />
                Pricing
              </CardTitle>
            </CardHeader>
            <CardContent>
              <PricingSummary pricing={manifest.pricing as HelperManifestPricing} />
            </CardContent>
          </Card>

          {/* Runtime */}
          <Card>
            <CardHeader className="pb-3">
              <CardTitle className="text-sm flex items-center gap-2">
                <Webhook className="h-4 w-4" />
                Runtime Configuration
              </CardTitle>
            </CardHeader>
            <CardContent>
              <RuntimeSummary hostRequirements={manifest.host_requirements as HostRequirements} />
            </CardContent>
          </Card>

          {/* Validation */}
          <Card>
            <CardHeader className="pb-3">
              <CardTitle className="text-sm flex items-center gap-2">
                <Check className="h-4 w-4" />
                Validation
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              {!validation ? (
                <Button
                  variant="outline"
                  onClick={handleValidate}
                  disabled={validateMutation.isPending}
                >
                  {validateMutation.isPending ? (
                    <>
                      <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                      Validating...
                    </>
                  ) : (
                    'Validate Manifest'
                  )}
                </Button>
              ) : (
                <div className="space-y-4">
                  {validation.valid ? (
                    <Alert className="border-green-500/50 bg-green-500/10">
                      <Check className="h-4 w-4 text-green-500" />
                      <AlertTitle className="text-green-500">Valid</AlertTitle>
                      <AlertDescription>
                        Your manifest is valid and ready to publish.
                      </AlertDescription>
                    </Alert>
                  ) : (
                    <Alert variant="destructive">
                      <AlertCircle className="h-4 w-4" />
                      <AlertTitle>Validation Errors</AlertTitle>
                      <AlertDescription>
                        <ul className="list-disc list-inside mt-2 space-y-1">
                          {validation.errors.map((error, i) => (
                            <li key={i} className="text-sm">
                              <code className="text-xs">{error.path}</code>: {error.message}
                            </li>
                          ))}
                        </ul>
                      </AlertDescription>
                    </Alert>
                  )}

                  {validation.warnings.length > 0 && (
                    <Alert className="border-yellow-500/50 bg-yellow-500/10">
                      <AlertTriangle className="h-4 w-4 text-yellow-500" />
                      <AlertTitle className="text-yellow-600">Warnings</AlertTitle>
                      <AlertDescription>
                        <ul className="list-disc list-inside mt-2 space-y-1">
                          {validation.warnings.map((warning, i) => (
                            <li key={i} className="text-sm">
                              <code className="text-xs">{warning.path}</code>: {warning.message}
                              {warning.suggestion && (
                                <span className="block text-xs text-muted-foreground ml-4">
                                  Suggestion: {warning.suggestion}
                                </span>
                              )}
                            </li>
                          ))}
                        </ul>
                      </AlertDescription>
                    </Alert>
                  )}
                </div>
              )}
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="manifest" className="mt-6">
          <Card>
            <CardHeader className="pb-3">
              <CardTitle className="text-sm flex items-center gap-2">
                <Code className="h-4 w-4" />
                Manifest JSON
              </CardTitle>
            </CardHeader>
            <CardContent>
              <pre className="overflow-auto rounded-lg bg-muted p-4 text-xs">
                {JSON.stringify(draft, null, 2)}
              </pre>
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>

      <Separator />

      {/* Publish Actions */}
      <div className="flex items-center justify-between">
        <div className="text-sm text-muted-foreground">
          {validation?.valid
            ? 'Your helper is ready to publish.'
            : 'Please validate your manifest before publishing.'}
        </div>
        <div className="flex gap-3">
          <Button variant="outline" disabled={isPublishing}>
            Save as Draft
          </Button>
          <Button
            onClick={handlePublish}
            disabled={!validation?.valid || isPublishing || createMutation.isPending}
          >
            {isPublishing || createMutation.isPending ? (
              <>
                <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                Publishing...
              </>
            ) : (
              <>
                <Rocket className="h-4 w-4 mr-2" />
                Publish Helper
              </>
            )}
          </Button>
        </div>
      </div>

      {createMutation.error && (
        <Alert variant="destructive">
          <AlertCircle className="h-4 w-4" />
          <AlertTitle>Publish Failed</AlertTitle>
          <AlertDescription>{createMutation.error.message}</AlertDescription>
        </Alert>
      )}
    </div>
  );
}

// ============================================================================
// Types
// ============================================================================

interface HostRequirements {
  level?: 'L1' | 'L2' | 'L3';
  webhook?: {
    url?: string;
    timeout_ms?: number;
    hmac_secret_ref?: string;
    headers?: Record<string, string>;
  };
  container?: {
    image?: string;
    profile?: string;
  };
}

// ============================================================================
// Runtime Summary
// ============================================================================

function RuntimeSummary({ hostRequirements }: { hostRequirements?: HostRequirements }) {
  if (!hostRequirements) {
    return <p className="text-sm text-muted-foreground">No runtime configured</p>;
  }

  const level = hostRequirements.level || 'L1';
  const webhook = hostRequirements.webhook;

  const levelInfo = {
    L1: { label: 'External Webhook', icon: Webhook, color: 'text-blue-500' },
    L2: { label: 'Native Container', icon: Server, color: 'text-green-500' },
    L3: { label: 'Trusted Container', icon: Shield, color: 'text-purple-500' },
  };

  const { label, icon: Icon, color } = levelInfo[level];

  return (
    <div className="space-y-3">
      <div className="flex items-center gap-2">
        <Icon className={`h-4 w-4 ${color}`} />
        <span className="font-medium text-sm">{label}</span>
        <Badge variant="outline" className="text-xs">
          {level}
        </Badge>
      </div>

      {level === 'L1' && webhook?.url && (
        <div className="pl-6 space-y-2 text-sm">
          <div className="flex items-start gap-2">
            <ExternalLink className="h-4 w-4 text-muted-foreground mt-0.5 flex-shrink-0" />
            <div className="min-w-0">
              <p className="text-muted-foreground text-xs">Webhook URL</p>
              <p className="font-mono text-xs break-all">{webhook.url}</p>
            </div>
          </div>

          <div className="flex gap-4 text-xs text-muted-foreground">
            <span>Timeout: {(webhook.timeout_ms || 30000) / 1000}s</span>
            {webhook.hmac_secret_ref && (
              <span className="flex items-center gap-1">
                <Shield className="h-3 w-3" />
                HMAC signed
              </span>
            )}
            {webhook.headers && Object.keys(webhook.headers).length > 0 && (
              <span>{Object.keys(webhook.headers).length} custom header(s)</span>
            )}
          </div>
        </div>
      )}

      {(level === 'L2' || level === 'L3') && (
        <div className="pl-6">
          <Badge variant="secondary" className="text-xs">
            Coming Soon
          </Badge>
        </div>
      )}
    </div>
  );
}

// ============================================================================
// Pricing Summary
// ============================================================================

function PricingSummary({ pricing }: { pricing?: HelperManifestPricing }) {
  if (!pricing) {
    return <p className="text-sm text-muted-foreground">No pricing configured</p>;
  }

  switch (pricing.model) {
    case 'per_run':
      return (
        <div className="text-sm">
          <p className="font-medium">Per-run pricing</p>
          <p className="text-muted-foreground">
            ${((pricing.amount_minor || 0) / 100).toFixed(2)} per run
            {pricing.platform_take_pct !== undefined && (
              <span> ({pricing.platform_take_pct}% platform fee)</span>
            )}
          </p>
        </div>
      );
    case 'credit_bucket':
      return (
        <div className="text-sm">
          <p className="font-medium">Credit bucket pricing</p>
          <p className="text-muted-foreground">
            {pricing.credits} credits for ${((pricing.package_minor || 0) / 100).toFixed(2)}
          </p>
        </div>
      );
    case 'hybrid':
      return (
        <div className="text-sm">
          <p className="font-medium">Hybrid pricing</p>
          <p className="text-muted-foreground">
            ${((pricing.base_minor || 0) / 100).toFixed(2)} base + $
            {((pricing.per_run_minor || 0) / 100).toFixed(2)} per run
          </p>
        </div>
      );
    default:
      return null;
  }
}
