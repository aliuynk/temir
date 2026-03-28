'use client';

import { useEffect, useMemo, useRef, useState } from 'react';

import { Badge } from '@temir/ui/badge';
import { Button } from '@temir/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@temir/ui/card';
import { Separator } from '@temir/ui/separator';

import { CostTicker } from '@/features/cost-stream';
import type { RenderableOutput } from '@/features/render-engine';

import {
  OrchestrationTimeline,
  type TimelineNode,
} from './orchestration-timeline';
import { OutputGallery } from './output-gallery';
import { ReceiptChainView, type ReceiptChainNode } from './receipt-chain-view';

interface DirectorRunViewProps {
  runId: string;
  status: 'pending' | 'running' | 'succeeded' | 'failed' | 'cancelled';
  helperId: string;
  helperName?: string;
  message?: string;
  mode?: string;

  /** Model invocations from the orchestration */
  modelInvocations: Array<{
    id: string;
    modelId: string;
    modelName?: string;
    status: 'pending' | 'running' | 'completed' | 'failed';
    costMinor: number;
    durationMs?: number;
    adapterType?: string;
    outputType?: string;
    builderId?: string;
    builderName?: string;
    receiptId?: string;
  }>;

  /** Rendered outputs from models */
  outputs: RenderableOutput[];

  /** Cost tracking state */
  costState: {
    cumulativeMinor: number;
    budgetCeilingMinor: number;
    sourceCosts: Record<string, number>;
    sourceStatuses: Record<string, 'running' | 'completed' | 'failed'>;
    status: 'active' | 'paused' | 'completed' | 'exceeded';
  };

  /** Response text from Temir AI */
  responseText?: string;

  /** Elapsed time in ms */
  elapsedMs?: number;

  /** Callbacks */
  onCancel?: () => void;
  onSteer?: (feedback: string) => void;
}

/**
 * DirectorRunView — the flagship "One to Rule Them All" experience.
 *
 * This is the real-time orchestration view where users see Temir AI
 * directing multiple models. It combines:
 *
 * - Left: Output gallery (multi-model results, streaming)
 * - Right sidebar: Orchestration timeline + cost ticker + receipt chain
 * - Bottom: Temir AI's response and steering controls
 *
 * The layout is designed to feel like a mission control dashboard —
 * professional, information-dense, but never overwhelming.
 */
export function DirectorRunView({
  runId,
  status,
  helperId,
  helperName,
  message,
  mode,
  modelInvocations,
  outputs,
  costState,
  responseText,
  elapsedMs,
  onCancel,
  onSteer,
}: DirectorRunViewProps) {
  const [steeringInput, setSteeringInput] = useState('');
  const responseRef = useRef<HTMLDivElement>(null);
  const isActive = status === 'pending' || status === 'running';
  const isDirectorMode = mode === 'director';

  useEffect(() => {
    if (responseRef.current && responseText) {
      responseRef.current.scrollTop = responseRef.current.scrollHeight;
    }
  }, [responseText]);

  const timelineNodes: TimelineNode[] = useMemo(
    () =>
      modelInvocations.map((inv) => ({
        id: inv.id,
        modelId: inv.modelId,
        modelName: inv.modelName,
        status: inv.status,
        costMinor: inv.costMinor,
        durationMs: inv.durationMs,
        adapterType: inv.adapterType,
        outputType: inv.outputType,
      })),
    [modelInvocations],
  );

  const receiptNodes: ReceiptChainNode[] = useMemo(
    () =>
      modelInvocations
        .filter((inv) => inv.status === 'completed' || inv.status === 'failed')
        .map((inv) => ({
          runId: inv.id,
          modelId: inv.modelId,
          modelName: inv.modelName,
          builderId: inv.builderId,
          builderName: inv.builderName,
          costMinor: inv.costMinor,
          status: inv.status === 'completed' ? 'succeeded' as const : 'failed' as const,
          receiptId: inv.receiptId,
        })),
    [modelInvocations],
  );

  const platformFee = Math.round(costState.cumulativeMinor * 0.1);

  return (
    <div className="space-y-4">
      {/* Top bar: status + controls */}
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-3">
          {isDirectorMode && (
            <Badge
              variant="default"
              className="bg-gradient-to-r from-primary to-purple-600 border-0 text-[11px] uppercase tracking-wider font-semibold px-2.5"
            >
              Director Mode
            </Badge>
          )}
          <div className="flex items-center gap-2">
            <div
              className={`w-2 h-2 rounded-full ${
                isActive ? 'bg-blue-500 animate-pulse' : status === 'succeeded' ? 'bg-green-500' : 'bg-red-500'
              }`}
            />
            <span className="text-sm font-medium capitalize">{status}</span>
          </div>
          {elapsedMs != null && (
            <span className="text-xs tabular-nums text-muted-foreground">
              {formatElapsed(elapsedMs)}
            </span>
          )}
        </div>

        <div className="flex items-center gap-2">
          {isActive && onCancel && (
            <Button variant="outline" size="sm" onClick={onCancel} className="text-destructive">
              Stop
            </Button>
          )}
        </div>
      </div>

      {/* User's original message */}
      {message && (
        <Card className="glass-panel border-primary/20">
          <CardContent className="py-3">
            <p className="text-sm">{message}</p>
          </CardContent>
        </Card>
      )}

      {/* Main director grid */}
      <div className="director-grid">
        {/* Left: Outputs area */}
        <div className="space-y-4 col-span-1 row-span-2">
          <OutputGallery
            outputs={outputs}
            isStreaming={isActive}
          />

          {/* Temir AI response */}
          {responseText && (
            <Card>
              <CardHeader className="pb-2">
                <div className="flex items-center gap-2">
                  <div className="w-5 h-5 rounded-full bg-gradient-to-br from-primary to-purple-600 flex items-center justify-center">
                    <span className="text-[10px] font-bold text-white">T</span>
                  </div>
                  <CardTitle className="text-sm">Temir AI</CardTitle>
                </div>
              </CardHeader>
              <CardContent>
                <div
                  ref={responseRef}
                  className="text-sm leading-relaxed max-h-64 overflow-y-auto"
                >
                  {responseText}
                  {isActive && (
                    <span className="inline-block w-1.5 h-4 bg-primary ml-0.5 animate-pulse" />
                  )}
                </div>
              </CardContent>
            </Card>
          )}

          {/* Steering input (director mode only) */}
          {isActive && isDirectorMode && onSteer && (
            <Card className="border-primary/30">
              <CardContent className="py-3">
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={steeringInput}
                    onChange={(e) => setSteeringInput(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' && steeringInput.trim()) {
                        onSteer(steeringInput.trim());
                        setSteeringInput('');
                      }
                    }}
                    placeholder="Steer the execution... (e.g. 'zoom in on section 3')"
                    className="flex-1 text-sm bg-transparent border-0 outline-none placeholder:text-muted-foreground/50"
                  />
                  <Button
                    size="sm"
                    disabled={!steeringInput.trim()}
                    onClick={() => {
                      if (steeringInput.trim()) {
                        onSteer(steeringInput.trim());
                        setSteeringInput('');
                      }
                    }}
                    className="h-7 text-xs"
                  >
                    Send
                  </Button>
                </div>
              </CardContent>
            </Card>
          )}
        </div>

        {/* Right sidebar: Timeline + Cost + Receipt */}
        <div className="space-y-4 col-span-1 row-span-2 lg:col-start-2">
          {/* Orchestration timeline */}
          <Card>
            <CardHeader className="pb-2">
              <CardTitle className="text-sm">Orchestration</CardTitle>
            </CardHeader>
            <CardContent>
              <OrchestrationTimeline
                nodes={timelineNodes}
                totalCostMinor={costState.cumulativeMinor}
                status={
                  isActive
                    ? 'orchestrating'
                    : status === 'succeeded'
                      ? 'completed'
                      : 'failed'
                }
                elapsedMs={elapsedMs}
              />
            </CardContent>
          </Card>

          {/* Live cost ticker */}
          <CostTicker
            runId={runId}
            cumulativeMinor={costState.cumulativeMinor}
            budgetCeilingMinor={costState.budgetCeilingMinor}
            sourceCosts={costState.sourceCosts}
            sourceStatuses={costState.sourceStatuses}
            status={costState.status}
          />

          {/* Receipt chain (shows after completion) */}
          {receiptNodes.length > 0 && (
            <ReceiptChainView
              nodes={receiptNodes}
              platformFeeMinor={platformFee}
              totalCostMinor={costState.cumulativeMinor}
              signatureVerified={status === 'succeeded' ? true : undefined}
            />
          )}
        </div>
      </div>
    </div>
  );
}

function formatElapsed(ms: number): string {
  if (ms < 1000) return `${ms}ms`;
  if (ms < 60000) return `${(ms / 1000).toFixed(1)}s`;
  const mins = Math.floor(ms / 60000);
  const secs = Math.floor((ms % 60000) / 1000);
  return `${mins}m ${secs}s`;
}
