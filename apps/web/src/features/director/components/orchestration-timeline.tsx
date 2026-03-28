'use client';

import { useMemo } from 'react';

import { Badge } from '@temir/ui/badge';
import { Separator } from '@temir/ui/separator';

export interface TimelineNode {
  id: string;
  modelId: string;
  modelName?: string;
  status: 'pending' | 'running' | 'completed' | 'failed';
  costMinor: number;
  durationMs?: number;
  startedAt?: string;
  completedAt?: string;
  adapterType?: string;
  outputType?: string;
}

interface OrchestrationTimelineProps {
  nodes: TimelineNode[];
  totalCostMinor: number;
  status: 'orchestrating' | 'completed' | 'failed';
  elapsedMs?: number;
}

function formatCost(minor: number): string {
  return `$${(minor / 100).toFixed(2)}`;
}

function formatDuration(ms: number): string {
  if (ms < 1000) return `${ms}ms`;
  return `${(ms / 1000).toFixed(1)}s`;
}

function getNodeStatusColor(status: TimelineNode['status']): string {
  switch (status) {
    case 'running':
      return 'border-blue-500 bg-blue-500/10';
    case 'completed':
      return 'border-green-500 bg-green-500/5';
    case 'failed':
      return 'border-red-500 bg-red-500/5';
    case 'pending':
      return 'border-muted-foreground/30 bg-muted/50';
  }
}

function getNodeDotColor(status: TimelineNode['status']): string {
  switch (status) {
    case 'running':
      return 'bg-blue-500 shadow-blue-500/50 shadow-lg';
    case 'completed':
      return 'bg-green-500';
    case 'failed':
      return 'bg-red-500';
    case 'pending':
      return 'bg-muted-foreground/30';
  }
}

function getAdapterIcon(type?: string): string {
  switch (type) {
    case 'streaming':
      return '⚡';
    case 'websocket':
      return '↔';
    case 'async_job':
      return '⏳';
    case 'http':
    default:
      return '→';
  }
}

function getOutputIcon(type?: string): string {
  if (!type) return '';
  if (type.startsWith('image/')) return '🖼';
  if (type.startsWith('video/')) return '🎬';
  if (type.startsWith('audio/')) return '🔊';
  if (type.startsWith('model/')) return '📐';
  if (type.includes('chart')) return '📊';
  return '📄';
}

/**
 * OrchestrationTimeline — real-time visual flow of model invocations.
 *
 * Shows Temir AI directing multiple models with live status updates,
 * cost accumulation, and output type indicators. Each node appears
 * with a staggered animation as models are invoked.
 */
export function OrchestrationTimeline({
  nodes,
  totalCostMinor,
  status,
  elapsedMs,
}: OrchestrationTimelineProps) {
  const sortedNodes = useMemo(
    () => [...nodes].sort((a, b) => {
      const statusOrder = { running: 0, pending: 1, completed: 2, failed: 3 };
      return statusOrder[a.status] - statusOrder[b.status];
    }),
    [nodes],
  );

  return (
    <div className="space-y-4">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <div
            className={`w-2 h-2 rounded-full ${
              status === 'orchestrating'
                ? 'bg-blue-500 animate-pulse'
                : status === 'completed'
                  ? 'bg-green-500'
                  : 'bg-red-500'
            }`}
          />
          <span className="text-sm font-medium">
            {status === 'orchestrating'
              ? 'Orchestrating'
              : status === 'completed'
                ? 'Completed'
                : 'Failed'}
          </span>
        </div>
        {elapsedMs != null && (
          <span className="text-xs tabular-nums text-muted-foreground">
            {formatDuration(elapsedMs)}
          </span>
        )}
      </div>

      {/* Timeline */}
      <div className="relative">
        {/* Connector line */}
        <div className="absolute left-[11px] top-0 bottom-0 w-px bg-border" />

        <div className="space-y-1">
          {/* Director node */}
          <div className="relative flex items-center gap-3 py-2 pl-7">
            <div className="absolute left-[7px] w-[9px] h-[9px] rounded-full bg-primary animate-glow-pulse" />
            <span className="text-sm font-semibold text-primary">Temir AI</span>
            <Badge variant="outline" className="text-[10px] h-5 px-1.5">
              Director
            </Badge>
          </div>

          {/* Model nodes */}
          {sortedNodes.map((node, index) => (
            <div
              key={node.id}
              className="animate-node-appear"
              style={{ animationDelay: `${index * 100}ms` }}
            >
              <TimelineNodeRow node={node} />
            </div>
          ))}

          {/* Orchestration in progress indicator */}
          {status === 'orchestrating' && (
            <div className="relative flex items-center gap-3 py-2 pl-7">
              <div className="absolute left-[7px] w-[9px] h-[9px] rounded-full bg-muted-foreground/20 animate-pulse" />
              <span className="text-xs text-muted-foreground italic">
                Discovering next model...
              </span>
            </div>
          )}
        </div>
      </div>

      <Separator />

      {/* Total cost */}
      <div className="flex items-center justify-between text-sm">
        <span className="text-muted-foreground">Total Cost</span>
        <span className="font-bold tabular-nums text-lg">
          {formatCost(totalCostMinor)}
        </span>
      </div>
    </div>
  );
}

function TimelineNodeRow({ node }: { node: TimelineNode }) {
  return (
    <div
      className={`relative flex items-start gap-3 py-2.5 pl-7 pr-3 rounded-lg ml-4 border transition-all duration-300 ${getNodeStatusColor(node.status)}`}
    >
      {/* Connector dot */}
      <div
        className={`absolute -left-[15px] top-4 w-[9px] h-[9px] rounded-full transition-colors ${getNodeDotColor(node.status)}`}
      />

      {/* Content */}
      <div className="flex-1 min-w-0 space-y-1">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <span className="text-xs opacity-60">
              {getAdapterIcon(node.adapterType)}
            </span>
            <span className="text-sm font-medium truncate">
              {node.modelName ?? node.modelId}
            </span>
            {node.outputType && (
              <span className="text-xs">{getOutputIcon(node.outputType)}</span>
            )}
          </div>
          <span className="text-xs tabular-nums font-medium whitespace-nowrap">
            {formatCost(node.costMinor)}
          </span>
        </div>

        <div className="flex items-center gap-3 text-[11px] text-muted-foreground">
          {node.status === 'running' && (
            <span className="flex items-center gap-1">
              <span className="w-1 h-1 rounded-full bg-blue-500 animate-pulse" />
              Running
            </span>
          )}
          {node.status === 'completed' && node.durationMs != null && (
            <span>{formatDuration(node.durationMs)}</span>
          )}
          {node.status === 'failed' && (
            <span className="text-red-500">Failed</span>
          )}
          {node.adapterType && (
            <span className="opacity-60">{node.adapterType}</span>
          )}
        </div>

        {/* Progress bar for running nodes */}
        {node.status === 'running' && (
          <div className="h-0.5 w-full rounded-full overflow-hidden mt-1">
            <div className="h-full animate-progress-stream rounded-full" />
          </div>
        )}
      </div>
    </div>
  );
}
