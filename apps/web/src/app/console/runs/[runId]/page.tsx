'use client';

import { useAuth } from '@clerk/nextjs';
import type { RunStatus } from '@temir/api-client';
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
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  Input,
  Label,
  PageHeader,
  Skeleton,
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
  Textarea,
  toast,
} from '@temir/ui';
import {
  AlertCircle,
  ArrowLeft,
  CheckCircle2,
  Clock,
  Copy,
  FileText,
  Loader2,
  Play,
  RefreshCw,
  XCircle,
} from 'lucide-react';
import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import { useCallback, useMemo, useState } from 'react';

import {
  useActiveInteraction,
  useActiveRun,
  useCancelRun,
  useRefundRun,
  useRespondToInteraction,
  useRunInteractions,
} from '@/features/console/hooks/use-runs';
import { useCostStream } from '@/features/cost-stream';
import { DirectorRunView } from '@/features/director';
import type { RenderableOutput } from '@/features/render-engine';
import { OutputRenderer } from '@/features/render-engine';
import { useRunSse } from '@/features/run-engine';
import { useAuthStore } from '@/stores';

// ============================================================================
// Status Configuration
// ============================================================================

const statusConfig: Record<
  RunStatus | 'awaiting_interaction' | 'awaiting_sub_agent',
  {
    icon: React.ReactNode;
    variant: 'default' | 'secondary' | 'destructive' | 'outline';
    label: string;
    description: string;
  }
> = {
  pending: {
    icon: <Clock className="h-4 w-4" />,
    variant: 'secondary',
    label: 'Pending',
    description: 'Waiting to start execution',
  },
  running: {
    icon: <Loader2 className="h-4 w-4 animate-spin" />,
    variant: 'default',
    label: 'Running',
    description: 'Currently executing',
  },
  awaiting_interaction: {
    icon: <AlertCircle className="h-4 w-4" />,
    variant: 'default',
    label: 'Awaiting Interaction',
    description: 'Waiting for human or agent input before execution can continue',
  },
  awaiting_sub_agent: {
    icon: <Clock className="h-4 w-4" />,
    variant: 'secondary',
    label: 'Awaiting Sub-Agent',
    description: 'Waiting for a delegated helper run to complete',
  },
  succeeded: {
    icon: <CheckCircle2 className="h-4 w-4" />,
    variant: 'outline',
    label: 'Succeeded',
    description: 'Completed successfully',
  },
  failed: {
    icon: <XCircle className="h-4 w-4" />,
    variant: 'destructive',
    label: 'Failed',
    description: 'Execution failed',
  },
  cancelled: {
    icon: <AlertCircle className="h-4 w-4" />,
    variant: 'secondary',
    label: 'Cancelled',
    description: 'Execution was cancelled',
  },
  refunded: {
    icon: <RefreshCw className="h-4 w-4" />,
    variant: 'secondary',
    label: 'Refunded',
    description: 'Execution was refunded',
  },
};

type ExtendedRunStatus = RunStatus | 'awaiting_interaction' | 'awaiting_sub_agent';

// ============================================================================
// Helpers
// ============================================================================

function formatDateTime(dateString: string): string {
  return new Date(dateString).toLocaleString('en-US', {
    dateStyle: 'medium',
    timeStyle: 'medium',
  });
}

function formatDuration(ms: number): string {
  if (ms < 1000) return `${ms}ms`;
  if (ms < 60000) return `${(ms / 1000).toFixed(2)}s`;
  const mins = Math.floor(ms / 60000);
  const secs = Math.floor((ms % 60000) / 1000);
  return `${mins}m ${secs}s`;
}

function formatPrice(minor: number, currency: string): string {
  if (minor === 0) return 'Free';
  return new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency,
    minimumFractionDigits: 2,
  }).format(minor / 100);
}

function parseInteractionPayload(raw: string): Record<string, unknown> | undefined {
  const trimmed = raw.trim();
  if (!trimmed) {
    return undefined;
  }

  const parsed = JSON.parse(trimmed);
  if (!parsed || Array.isArray(parsed) || typeof parsed !== 'object') {
    throw new Error('Interaction response data must be a JSON object');
  }

  return parsed as Record<string, unknown>;
}

const rawApiBaseUrl = process.env.NEXT_PUBLIC_API_BASE_URL || 'http://localhost:4000';
const sseApiBaseUrl = rawApiBaseUrl.endsWith('/v1') ? rawApiBaseUrl : `${rawApiBaseUrl}/v1`;

function JsonViewer({ data, title }: { data: unknown; title: string }) {
  const json = JSON.stringify(data, null, 2);

  const handleCopy = () => {
    navigator.clipboard.writeText(json);
    toast.success('Copied to clipboard');
  };

  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between">
        <h4 className="text-sm font-medium">{title}</h4>
        <Button variant="ghost" size="sm" onClick={handleCopy}>
          <Copy className="h-3 w-3 mr-1" />
          Copy
        </Button>
      </div>
      <pre className="p-4 rounded-lg bg-muted overflow-x-auto text-xs font-mono max-h-96">
        {json}
      </pre>
    </div>
  );
}

// ============================================================================
// Page Component
// ============================================================================

export default function RunDetailPage() {
  const { getToken } = useAuth();
  const params = useParams();
  const router = useRouter();
  const runId = params.runId as string;
  const { currentTenant, hasPermission, canManageBilling } = useAuthStore();
  const [isCancelDialogOpen, setIsCancelDialogOpen] = useState(false);
  const [cancelReason, setCancelReason] = useState('');
  const [isRefundDialogOpen, setIsRefundDialogOpen] = useState(false);
  const [refundReason, setRefundReason] = useState('');
  const [interactionMessage, setInteractionMessage] = useState('');
  const [interactionData, setInteractionData] = useState('');

  const { data: run, isLoading, error, refetch, isRefetching } = useActiveRun(runId);
  const cancelMutation = useCancelRun();
  const refundMutation = useRefundRun();
  const interactionMutation = useRespondToInteraction();
  const costStream = useCostStream(runId);
  const activeStatuses = new Set([
    'pending',
    'running',
    'awaiting_interaction',
    'awaiting_sub_agent',
  ]);
  const currentStatus = run?.status as ExtendedRunStatus | undefined;
  const isAwaitingInteraction = currentStatus === 'awaiting_interaction';
  const { data: activeInteraction } = useActiveInteraction(runId, {
    enabled: isAwaitingInteraction,
  });
  const { data: interactionHistory = [] } = useRunInteractions(runId, {
    enabled: Boolean(isAwaitingInteraction || currentStatus === 'awaiting_sub_agent'),
  });

  const statusKey = (run?.status ?? 'pending') as ExtendedRunStatus;
  const statusInfo = statusConfig[statusKey];
  const duration =
    run?.updatedAt && run?.createdAt
      ? new Date(run.updatedAt).getTime() - new Date(run.createdAt).getTime()
      : 0;
  const isActive = activeStatuses.has((run?.status ?? 'pending') as ExtendedRunStatus);
  const canCancel = isActive && hasPermission('run');
  const canRefund = run?.status === 'succeeded' && canManageBilling();

  const isDirectorMode = useMemo(() => {
    const outputs = run?.outputs as Record<string, unknown> | undefined;
    if (!outputs) return false;
    return (
      outputs.mode === 'director' ||
      Array.isArray(outputs.model_invocations) ||
      Array.isArray(outputs.rendered_outputs)
    );
  }, [run?.outputs]);

  const directorData = useMemo(() => {
    if (!isDirectorMode || !run?.outputs) return null;
    const outputs = run.outputs as Record<string, unknown>;

    const modelInvocations = (
      (outputs.delegated_runs as Array<Record<string, unknown>>) ?? []
    )
      .concat((outputs.model_invocations as Array<Record<string, unknown>>) ?? [])
      .map((inv, i) => ({
        id: (inv.run_id as string) ?? (inv.model_id as string) ?? `inv-${i}`,
        modelId: (inv.helper_id as string) ?? (inv.model_id as string) ?? 'unknown',
        modelName: inv.model_name as string | undefined,
        status: ((inv.status as string) === 'succeeded' ? 'completed' : (inv.status as string) ?? 'completed') as
          | 'pending'
          | 'running'
          | 'completed'
          | 'failed',
        costMinor: (inv.cost_minor as number) ?? 0,
        durationMs: inv.duration_ms as number | undefined,
        adapterType: inv.adapter_type as string | undefined,
        outputType: inv.content_type as string | undefined,
        builderId: inv.builder_id as string | undefined,
        builderName: inv.builder_name as string | undefined,
        receiptId: inv.receipt_id as string | undefined,
      }));

    const renderedOutputs: RenderableOutput[] = (
      (outputs.rendered_outputs as Array<Record<string, unknown>>) ?? []
    ).map((out, i) => ({
      id: `output-${i}`,
      contentType: (out.content_type as string) ?? 'text/plain',
      data: (out.data as RenderableOutput['data']) ?? {
        kind: 'inline' as const,
        value: JSON.stringify(out),
      },
      label: out.label as string | undefined,
      sourceModel: out.source_model as string | undefined,
      metadata: out.metadata as Record<string, unknown> | undefined,
    }));

    if (renderedOutputs.length === 0 && outputs.response) {
      renderedOutputs.push({
        id: 'response-text',
        contentType: 'text/markdown',
        data: { kind: 'inline', value: outputs.response as string },
        label: 'Response',
        sourceModel: 'temir-ai',
      });
    }

    return {
      modelInvocations,
      renderedOutputs,
      responseText: outputs.response as string | undefined,
      totalCostMinor: (outputs.total_cost_minor as number) ?? 0,
      mode: (outputs.mode as string) ?? 'standard',
    };
  }, [isDirectorMode, run?.outputs]);

  const richOutputs: RenderableOutput[] = useMemo(() => {
    if (!run?.outputs || isDirectorMode) return [];
    const outputs = run.outputs as Record<string, unknown>;

    if (typeof outputs.text === 'string') {
      return [
        {
          id: 'text-output',
          contentType: 'text/markdown',
          data: { kind: 'inline' as const, value: outputs.text as string },
          label: 'Result',
        },
      ];
    }

    if (typeof outputs.content_type === 'string') {
      return [
        {
          id: 'typed-output',
          contentType: outputs.content_type as string,
          data: (outputs.data as RenderableOutput['data']) ?? {
            kind: 'inline' as const,
            value: JSON.stringify(outputs),
          },
          label: 'Result',
          metadata: outputs.metadata as Record<string, unknown> | undefined,
        },
      ];
    }

    return [];
  }, [run?.outputs, isDirectorMode]);

  const handleSteer = useCallback((feedback: string) => {
    if (activeInteraction) {
      setInteractionMessage(feedback);
      toast.info('Interaction request updated below. Review and respond to continue the run.');
      return;
    }

    toast.info('This run has no active interaction request.');
  }, [activeInteraction]);

  const handleSseStatus = useCallback(
    (event: { detail?: Record<string, unknown> | null }) => {
      if (event.detail) {
        costStream.processCostEvent(event.detail);
      }
    },
    [costStream.processCostEvent],
  );

  const handleSseComplete = useCallback(() => {
    void refetch();
  }, [refetch]);

  useRunSse({
    apiBaseUrl: sseApiBaseUrl,
    runId,
    tenantId: currentTenant?.id ?? '',
    getAuthToken: getToken,
    onStatus: handleSseStatus,
    onComplete: handleSseComplete,
    enabled: Boolean(currentTenant?.id && runId && isActive),
  });

  const handleCancel = async () => {
    try {
      await cancelMutation.mutateAsync({
        runId,
        reason: cancelReason.trim() || undefined,
      });
      toast.success('Cancellation requested');
      setIsCancelDialogOpen(false);
      setCancelReason('');
      await refetch();
    } catch (e) {
      toast.error((e as Error).message ?? 'Failed to cancel run');
    }
  };

  const handleRefund = async () => {
    try {
      await refundMutation.mutateAsync({
        runId,
        reason: refundReason.trim() || undefined,
      });
      toast.success('Refund processed');
      setIsRefundDialogOpen(false);
      setRefundReason('');
      await refetch();
    } catch (e) {
      toast.error((e as Error).message ?? 'Failed to refund run');
    }
  };

  const handleInteractionResponse = async (action: 'respond' | 'skip' | 'abort') => {
    if (!activeInteraction) {
      toast.error('No active interaction request');
      return;
    }

    try {
      await interactionMutation.mutateAsync({
        runId,
        interactionId: activeInteraction.interactionId,
        action,
        data: action === 'respond' ? parseInteractionPayload(interactionData) : undefined,
        message: interactionMessage.trim() || undefined,
      });

      toast.success(
        action === 'respond'
          ? 'Interaction response sent'
          : action === 'skip'
            ? 'Interaction skipped'
            : 'Interaction aborted',
      );
      setInteractionData('');
      setInteractionMessage('');
      await refetch();
    } catch (e) {
      toast.error((e as Error).message ?? 'Failed to respond to interaction');
    }
  };

  if (!currentTenant) {
    return (
      <div className="space-y-8">
        <PageHeader title="Run Details" />
        <Alert>
          <AlertCircle className="h-4 w-4" />
          <AlertTitle>No workspace selected</AlertTitle>
          <AlertDescription>Please select a workspace to view run details.</AlertDescription>
        </Alert>
      </div>
    );
  }

  if (error) {
    return (
      <div className="space-y-8">
        <PageHeader
          title="Run Details"
          actions={
            <Button variant="outline" size="sm" onClick={() => router.back()}>
              <ArrowLeft className="mr-2 h-4 w-4" />
              Back
            </Button>
          }
        />
        <Alert variant="destructive">
          <AlertCircle className="h-4 w-4" />
          <AlertTitle>Error loading run</AlertTitle>
          <AlertDescription>
            {error.message}
            <Button variant="outline" size="sm" className="ml-4" onClick={() => refetch()}>
              Try again
            </Button>
          </AlertDescription>
        </Alert>
      </div>
    );
  }

  if (isLoading) {
    return (
      <div className="space-y-8">
        <div className="flex items-center justify-between">
          <div className="space-y-2">
            <Skeleton className="h-8 w-64" />
            <Skeleton className="h-4 w-48" />
          </div>
          <Skeleton className="h-10 w-24" />
        </div>

        <div className="grid gap-4 md:grid-cols-4">
          {Array.from({ length: 4 }).map((_, i) => (
            <Card key={i}>
              <CardHeader className="pb-2">
                <Skeleton className="h-4 w-20" />
              </CardHeader>
              <CardContent>
                <Skeleton className="h-6 w-24" />
              </CardContent>
            </Card>
          ))}
        </div>

        <Card>
          <CardHeader>
            <Skeleton className="h-6 w-32" />
          </CardHeader>
          <CardContent>
            <Skeleton className="h-64 w-full" />
          </CardContent>
        </Card>
      </div>
    );
  }

  if (!run) {
    return (
      <div className="space-y-8">
        <PageHeader
          title="Run Not Found"
          actions={
            <Button variant="outline" size="sm" onClick={() => router.back()}>
              <ArrowLeft className="mr-2 h-4 w-4" />
              Back
            </Button>
          }
        />
        <Alert>
          <AlertCircle className="h-4 w-4" />
          <AlertTitle>Run not found</AlertTitle>
          <AlertDescription>
            The run you're looking for doesn't exist or you don't have access to it.
          </AlertDescription>
        </Alert>
      </div>
    );
  }

  // ──────────────────────────────────────────────────────────────────────────
  // Director Mode — full-screen orchestration experience
  // ──────────────────────────────────────────────────────────────────────────
  if (isDirectorMode && directorData) {
    return (
      <div className="space-y-4">
        <PageHeader
          title={
            <div className="flex items-center gap-3">
              <span>Run</span>
              <code className="text-lg font-mono text-muted-foreground">
                {run.runId ? `${run.runId.substring(0, 12)}...` : ''}
              </code>
            </div>
          }
          actions={
            <div className="flex items-center gap-2">
              {canRefund && (
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => setIsRefundDialogOpen(true)}
                  className="text-destructive hover:text-destructive"
                >
                  Refund
                </Button>
              )}
              <Button variant="outline" size="sm" onClick={() => refetch()} disabled={isRefetching}>
                {isRefetching ? <Loader2 className="h-4 w-4 animate-spin" /> : <RefreshCw className="h-4 w-4" />}
              </Button>
              <Button variant="outline" size="sm" onClick={() => router.back()}>
                <ArrowLeft className="h-4 w-4" />
              </Button>
            </div>
          }
        />
        <DirectorRunView
          runId={runId}
          status={
            (statusKey === 'awaiting_interaction' || statusKey === 'awaiting_sub_agent'
              ? 'running'
              : statusKey) as 'pending' | 'running' | 'succeeded' | 'failed' | 'cancelled'
          }
          helperId={run.hostId ?? 'temir-ai'}
          helperName="Temir AI"
          mode={directorData.mode}
          modelInvocations={directorData.modelInvocations}
          outputs={directorData.renderedOutputs}
          costState={{
            cumulativeMinor: directorData.totalCostMinor || costStream.cumulativeMinor,
            budgetCeilingMinor: costStream.budgetCeilingMinor,
            sourceCosts: costStream.sourceCosts,
            sourceStatuses: costStream.sourceStatuses,
            status: isActive ? 'active' : 'completed',
          }}
          responseText={directorData.responseText}
          elapsedMs={duration}
          onCancel={canCancel ? () => setIsCancelDialogOpen(true) : undefined}
          onSteer={isActive ? handleSteer : undefined}
        />

        {/* Cancel/Refund dialogs (reused from below) */}
        <Dialog open={isCancelDialogOpen} onOpenChange={setIsCancelDialogOpen}>
          <DialogContent>
            <DialogHeader>
              <DialogTitle>Cancel this run?</DialogTitle>
              <DialogDescription>
                This requests cancellation. The run may still finish if it completes before the cancel takes effect.
              </DialogDescription>
            </DialogHeader>
            <div className="space-y-2">
              <Label htmlFor="cancel-reason-dir">Reason (optional)</Label>
              <Input id="cancel-reason-dir" value={cancelReason} onChange={(e) => setCancelReason(e.target.value)} placeholder="e.g. Wrong inputs" maxLength={500} disabled={cancelMutation.isPending} />
            </div>
            <DialogFooter>
              <Button variant="outline" onClick={() => setIsCancelDialogOpen(false)} disabled={cancelMutation.isPending}>Back</Button>
              <Button onClick={handleCancel} disabled={cancelMutation.isPending} className="bg-destructive text-destructive-foreground hover:bg-destructive/90">
                {cancelMutation.isPending ? <><Loader2 className="h-4 w-4 mr-2 animate-spin" />Cancelling...</> : 'Cancel Run'}
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
        <Dialog open={isRefundDialogOpen} onOpenChange={setIsRefundDialogOpen}>
          <DialogContent>
            <DialogHeader>
              <DialogTitle>Refund this run?</DialogTitle>
              <DialogDescription>This reverses the run's ledger postings.</DialogDescription>
            </DialogHeader>
            <div className="space-y-2">
              <Label htmlFor="refund-reason-dir">Reason (optional)</Label>
              <Input id="refund-reason-dir" value={refundReason} onChange={(e) => setRefundReason(e.target.value)} placeholder="e.g. Incorrect result" maxLength={500} disabled={refundMutation.isPending} />
            </div>
            <DialogFooter>
              <Button variant="outline" onClick={() => setIsRefundDialogOpen(false)} disabled={refundMutation.isPending}>Back</Button>
              <Button onClick={handleRefund} disabled={refundMutation.isPending} className="bg-destructive text-destructive-foreground hover:bg-destructive/90">
                {refundMutation.isPending ? <><Loader2 className="h-4 w-4 mr-2 animate-spin" />Refunding...</> : 'Refund Run'}
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      </div>
    );
  }

  // ──────────────────────────────────────────────────────────────────────────
  // Standard Mode — enhanced with Render Engine
  // ──────────────────────────────────────────────────────────────────────────
  return (
    <div className="space-y-8">
      {/* Header */}
      <PageHeader
        title={
          <div className="flex items-center gap-3">
            <span>Run</span>
            <code className="text-lg font-mono text-muted-foreground">
              {run.runId ? `${run.runId.substring(0, 12)}...` : ''}
            </code>
          </div>
        }
        description={run.surface ? `Surface: ${run.surface}` : undefined}
        actions={
          <div className="flex items-center gap-2">
            {canRefund && (
              <Button
                variant="outline"
                size="sm"
                onClick={() => setIsRefundDialogOpen(true)}
                disabled={refundMutation.isPending}
                className="text-destructive hover:text-destructive"
              >
                Refund
              </Button>
            )}
            {canCancel && (
              <Button
                variant="outline"
                size="sm"
                onClick={() => setIsCancelDialogOpen(true)}
                disabled={cancelMutation.isPending}
                className="text-destructive hover:text-destructive"
              >
                Cancel
              </Button>
            )}
            <Button variant="outline" size="sm" onClick={() => refetch()} disabled={isRefetching}>
              {isRefetching ? (
                <Loader2 className="mr-2 h-4 w-4 animate-spin" />
              ) : (
                <RefreshCw className="mr-2 h-4 w-4" />
              )}
              Refresh
            </Button>
            <Button variant="outline" size="sm" onClick={() => router.back()}>
              <ArrowLeft className="mr-2 h-4 w-4" />
              Back
            </Button>
          </div>
        }
      />

      {/* Status Banner */}
      <Card
        className={`border-l-4 ${
          run.status === 'succeeded'
            ? 'border-l-green-500'
            : run.status === 'failed'
              ? 'border-l-red-500'
              : run.status === 'running'
                ? 'border-l-blue-500'
                : currentStatus === 'awaiting_interaction'
                  ? 'border-l-amber-500'
                : run.status === 'refunded'
                  ? 'border-l-purple-500'
                  : 'border-l-muted-foreground'
        }`}
      >
        <CardContent className="flex items-center justify-between py-4">
          <div className="flex items-center gap-4">
            <Badge variant={statusInfo.variant} className="gap-1.5 px-3 py-1.5 text-sm">
              {statusInfo.icon}
              {statusInfo.label}
            </Badge>
            <span className="text-muted-foreground">{statusInfo.description}</span>
            {isActive && (
              <span className="text-xs text-muted-foreground animate-pulse">• Auto-refreshing</span>
            )}
          </div>
          {run.receiptId && (
            <Button variant="outline" size="sm" asChild>
              <Link href={`/console/receipts/${run.receiptId}`}>
                <FileText className="mr-2 h-4 w-4" />
                View Receipt
              </Link>
            </Button>
          )}
        </CardContent>
      </Card>

      {/* Metrics Grid */}
      <div className="grid gap-4 md:grid-cols-4">
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-medium text-muted-foreground">Surface</CardTitle>
          </CardHeader>
          <CardContent>
            <Badge variant="outline" className="capitalize text-base">
              {run.surface}
            </Badge>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-medium text-muted-foreground">Cost</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">
              {formatPrice(run.priceMinor ?? 0, run.currency ?? 'USD')}
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-medium text-muted-foreground">Duration</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold tabular-nums">
              {isActive ? (
                <span className="flex items-center gap-2">
                  <Loader2 className="h-5 w-5 animate-spin" />
                  Running...
                </span>
              ) : (
                formatDuration(duration)
              )}
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-medium text-muted-foreground">Created</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="text-sm font-medium">
              {run.createdAt ? formatDateTime(run.createdAt) : '--'}
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Error Display */}
      {run.error && Object.keys(run.error).length > 0 && (
        <Alert variant="destructive">
          <XCircle className="h-4 w-4" />
          <AlertTitle>Execution Error</AlertTitle>
          <AlertDescription>
            <pre className="mt-2 text-sm whitespace-pre-wrap">
              {JSON.stringify(run.error, null, 2)}
            </pre>
          </AlertDescription>
        </Alert>
      )}

      {activeInteraction && (
        <Card className="border-l-4 border-l-amber-500">
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <AlertCircle className="h-5 w-5 text-amber-500" />
              Action Required
            </CardTitle>
            <CardDescription>
              {activeInteraction.interactionName} • Deadline {formatDateTime(activeInteraction.deadline)}
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            {activeInteraction.prompt && (
              <div className="space-y-1">
                <h4 className="text-sm font-medium">Prompt</h4>
                <p className="text-sm text-muted-foreground whitespace-pre-wrap">
                  {activeInteraction.prompt}
                </p>
              </div>
            )}

            <div className="flex flex-wrap gap-2">
              <Badge variant="outline">Priority: {activeInteraction.priority}</Badge>
              {activeInteraction.requiresApproval && (
                <Badge variant="secondary">Approval required</Badge>
              )}
            </div>

            {activeInteraction.context && Object.keys(activeInteraction.context).length > 0 && (
              <JsonViewer data={activeInteraction.context} title="Interaction Context" />
            )}

            <div className="grid gap-4 lg:grid-cols-2">
              <div className="space-y-2">
                <Label htmlFor="interaction-message">Message</Label>
                <Input
                  id="interaction-message"
                  value={interactionMessage}
                  onChange={(e) => setInteractionMessage(e.target.value)}
                  placeholder="Optional note for the workflow"
                  disabled={interactionMutation.isPending}
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="interaction-data">Response Data (JSON object)</Label>
                <Textarea
                  id="interaction-data"
                  value={interactionData}
                  onChange={(e) => setInteractionData(e.target.value)}
                  placeholder='{"approved": true}'
                  className="min-h-28 font-mono text-xs"
                  disabled={interactionMutation.isPending}
                />
              </div>
            </div>

            <div className="flex flex-wrap gap-2">
              <Button
                onClick={() => handleInteractionResponse('respond')}
                disabled={interactionMutation.isPending}
              >
                {interactionMutation.isPending ? (
                  <>
                    <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                    Sending...
                  </>
                ) : (
                  'Respond'
                )}
              </Button>
              <Button
                variant="outline"
                onClick={() => handleInteractionResponse('skip')}
                disabled={interactionMutation.isPending}
              >
                Skip
              </Button>
              <Button
                variant="destructive"
                onClick={() => handleInteractionResponse('abort')}
                disabled={interactionMutation.isPending}
              >
                Abort
              </Button>
            </div>
          </CardContent>
        </Card>
      )}

      {/* Inputs/Outputs Tabs */}
      <Card>
        <Tabs defaultValue="outputs">
          <CardHeader className="pb-0">
            <TabsList>
              <TabsTrigger value="outputs">Outputs</TabsTrigger>
              {interactionHistory.length > 0 && (
                <TabsTrigger value="interactions">
                  Interactions ({interactionHistory.length})
                </TabsTrigger>
              )}
              {run.events && run.events.length > 0 && (
                <TabsTrigger value="events">Events ({run.events.length})</TabsTrigger>
              )}
            </TabsList>
          </CardHeader>
          <CardContent className="pt-6">
            <TabsContent value="outputs" className="mt-0">
              {richOutputs.length > 0 ? (
                <div className="space-y-4">
                  {richOutputs.map((output) => (
                    <OutputRenderer key={output.id} output={output} />
                  ))}
                </div>
              ) : run.outputs && Object.keys(run.outputs).length > 0 ? (
                <JsonViewer data={run.outputs} title="Run Outputs" />
              ) : (
                <div className="flex flex-col items-center justify-center py-12 text-center">
                  <Play className="h-8 w-8 text-muted-foreground mb-3" />
                  <p className="text-muted-foreground">
                    {isActive ? 'Waiting for outputs...' : 'No outputs available'}
                  </p>
                </div>
              )}
            </TabsContent>

            {/* Inputs are not currently returned by the Get Run API; this tab is reserved for future use */}

            {interactionHistory.length > 0 && (
              <TabsContent value="interactions" className="mt-0">
                <div className="space-y-4">
                  {interactionHistory.map((interaction) => (
                    <Card key={interaction.interactionId}>
                      <CardHeader className="pb-3">
                        <div className="flex items-center justify-between gap-3">
                          <div>
                            <CardTitle className="text-base">{interaction.interactionName}</CardTitle>
                            <CardDescription>
                              Created {formatDateTime(interaction.createdAt)}
                            </CardDescription>
                          </div>
                          <div className="flex gap-2">
                            <Badge variant="outline">{interaction.priority}</Badge>
                            <Badge variant="secondary">{interaction.status}</Badge>
                          </div>
                        </div>
                      </CardHeader>
                      <CardContent className="space-y-3">
                        {interaction.prompt && (
                          <p className="text-sm text-muted-foreground whitespace-pre-wrap">
                            {interaction.prompt}
                          </p>
                        )}
                        <dl className="grid gap-2 text-sm sm:grid-cols-2">
                          <div>
                            <dt className="text-muted-foreground">Deadline</dt>
                            <dd>{formatDateTime(interaction.deadline)}</dd>
                          </div>
                          <div>
                            <dt className="text-muted-foreground">Response</dt>
                            <dd>{interaction.responseAction ?? '-'}</dd>
                          </div>
                          <div>
                            <dt className="text-muted-foreground">Responder</dt>
                            <dd>{interaction.responderType ?? '-'}</dd>
                          </div>
                          <div>
                            <dt className="text-muted-foreground">Responded At</dt>
                            <dd>
                              {interaction.respondedAt
                                ? formatDateTime(interaction.respondedAt)
                                : '-'}
                            </dd>
                          </div>
                        </dl>
                      </CardContent>
                    </Card>
                  ))}
                </div>
              </TabsContent>
            )}

            {run.events && run.events.length > 0 && (
              <TabsContent value="events" className="mt-0">
                <div className="space-y-4">
                  <h4 className="text-sm font-medium">Event Timeline</h4>
                  <div className="relative border-l-2 border-muted pl-4 space-y-6">
                    {run.events.map((event, index) => (
                      <div key={event.eventId} className="relative">
                        <div className="absolute -left-[21px] w-4 h-4 rounded-full bg-background border-2 border-primary" />
                        <div className="space-y-1">
                          <div className="flex items-center gap-2">
                            <Badge variant="outline" className="capitalize">
                              {event.status}
                            </Badge>
                            <span className="text-xs text-muted-foreground">
                              {event.createdAt ? formatDateTime(event.createdAt) : '--'}
                            </span>
                          </div>
                          {event.detail && Object.keys(event.detail).length > 0 && (
                            <pre className="text-xs font-mono text-muted-foreground bg-muted p-2 rounded overflow-x-auto">
                              {JSON.stringify(event.detail, null, 2)}
                            </pre>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              </TabsContent>
            )}
          </CardContent>
        </Tabs>
      </Card>

      {/* Metadata */}
      <Card>
        <CardHeader>
          <CardTitle>Run Metadata</CardTitle>
          <CardDescription>Technical details about this run</CardDescription>
        </CardHeader>
        <CardContent>
          <dl className="grid gap-4 sm:grid-cols-2">
            <div>
              <dt className="text-sm font-medium text-muted-foreground">Run ID</dt>
              <dd className="mt-1 font-mono text-sm">{run.runId ?? ''}</dd>
            </div>
            <div>
              <dt className="text-sm font-medium text-muted-foreground">Surface</dt>
              <dd className="mt-1 font-mono text-sm">{run.surface ?? '-'}</dd>
            </div>
            {run.hostId && (
              <div>
                <dt className="text-sm font-medium text-muted-foreground">Host</dt>
                <dd className="mt-1 font-mono text-sm">{run.hostId}</dd>
              </div>
            )}
            {run.receiptId && (
              <div>
                <dt className="text-sm font-medium text-muted-foreground">Receipt</dt>
                <dd className="mt-1 font-mono text-sm">{run.receiptId}</dd>
              </div>
            )}
            {run.createdAt && (
              <div>
                <dt className="text-sm font-medium text-muted-foreground">Created</dt>
                <dd className="mt-1 font-mono text-sm">{formatDateTime(run.createdAt)}</dd>
              </div>
            )}
            {run.updatedAt && (
              <div>
                <dt className="text-sm font-medium text-muted-foreground">Last Updated</dt>
                <dd className="mt-1 font-mono text-sm">{formatDateTime(run.updatedAt)}</dd>
              </div>
            )}
          </dl>
        </CardContent>
      </Card>

      <Dialog open={isCancelDialogOpen} onOpenChange={setIsCancelDialogOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Cancel this run?</DialogTitle>
            <DialogDescription>
              This requests cancellation via Temporal. The run may still finish if it completes
              before the cancel takes effect.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-2">
            <Label htmlFor="cancel-reason">Reason (optional)</Label>
            <Input
              id="cancel-reason"
              value={cancelReason}
              onChange={(e) => setCancelReason(e.target.value)}
              placeholder="e.g. Wrong inputs, no longer needed"
              maxLength={500}
              disabled={cancelMutation.isPending}
            />
          </div>
          <DialogFooter>
            <Button
              variant="outline"
              onClick={() => setIsCancelDialogOpen(false)}
              disabled={cancelMutation.isPending}
            >
              Back
            </Button>
            <Button
              onClick={handleCancel}
              disabled={cancelMutation.isPending}
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
            >
              {cancelMutation.isPending ? (
                <>
                  <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                  Cancelling...
                </>
              ) : (
                'Cancel Run'
              )}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={isRefundDialogOpen} onOpenChange={setIsRefundDialogOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Refund this run?</DialogTitle>
            <DialogDescription>
              This reverses the run’s ledger postings. If the run was funded by card, it also issues
              a Stripe refund.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-2">
            <Label htmlFor="refund-reason">Reason (optional)</Label>
            <Input
              id="refund-reason"
              value={refundReason}
              onChange={(e) => setRefundReason(e.target.value)}
              placeholder="e.g. Incorrect result, billing correction"
              maxLength={500}
              disabled={refundMutation.isPending}
            />
          </div>
          <DialogFooter>
            <Button
              variant="outline"
              onClick={() => setIsRefundDialogOpen(false)}
              disabled={refundMutation.isPending}
            >
              Back
            </Button>
            <Button
              onClick={handleRefund}
              disabled={refundMutation.isPending}
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
            >
              {refundMutation.isPending ? (
                <>
                  <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                  Refunding...
                </>
              ) : (
                'Refund Run'
              )}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
