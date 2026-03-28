'use client';

import { Badge } from '@temir/ui/badge';
import { Card, CardContent, CardHeader, CardTitle } from '@temir/ui/card';

export interface ReceiptChainNode {
  runId: string;
  modelId: string;
  modelName?: string;
  builderId?: string;
  builderName?: string;
  costMinor: number;
  builderEarningMinor?: number;
  status: 'succeeded' | 'failed' | 'running';
  receiptId?: string;
}

interface ReceiptChainViewProps {
  nodes: ReceiptChainNode[];
  platformFeeMinor: number;
  totalCostMinor: number;
  receiptId?: string;
  signatureVerified?: boolean;
}

function formatCost(minor: number): string {
  return `$${(minor / 100).toFixed(2)}`;
}

/**
 * ReceiptChainView — visualizes how costs flow through the orchestration.
 *
 * Shows each model's cost, the builder who earns from it, the platform fee,
 * and the total. This is the trust differentiator — users see exactly where
 * every cent goes.
 */
export function ReceiptChainView({
  nodes,
  platformFeeMinor,
  totalCostMinor,
  receiptId,
  signatureVerified,
}: ReceiptChainViewProps) {
  const succeededNodes = nodes.filter((n) => n.status === 'succeeded');
  const modelCosts = succeededNodes.reduce((sum, n) => sum + n.costMinor, 0);

  return (
    <Card className="overflow-hidden">
      <CardHeader className="pb-3">
        <div className="flex items-center justify-between">
          <CardTitle className="text-sm font-medium">Receipt Chain</CardTitle>
          {signatureVerified != null && (
            <Badge
              variant={signatureVerified ? 'default' : 'destructive'}
              className="text-[10px] h-5"
            >
              {signatureVerified ? 'EdDSA ✓' : 'Unverified'}
            </Badge>
          )}
        </div>
      </CardHeader>

      <CardContent className="space-y-0">
        {/* Model costs */}
        {succeededNodes.map((node) => (
          <div
            key={node.runId}
            className="flex items-center justify-between py-2.5 border-b border-dashed border-border/50 last:border-0"
          >
            <div className="flex-1 min-w-0">
              <div className="flex items-center gap-2">
                <div className="w-1.5 h-1.5 rounded-full bg-green-500 shrink-0" />
                <span className="text-sm font-medium truncate">
                  {node.modelName ?? node.modelId}
                </span>
              </div>
              {node.builderName && (
                <span className="text-[11px] text-muted-foreground ml-3.5">
                  {node.builderName}
                  {node.builderEarningMinor != null && (
                    <span className="text-green-600 dark:text-green-400 ml-1">
                      earns {formatCost(node.builderEarningMinor)}
                    </span>
                  )}
                </span>
              )}
            </div>
            <span className="text-sm tabular-nums font-medium ml-3">
              {formatCost(node.costMinor)}
            </span>
          </div>
        ))}

        {/* Platform fee */}
        {platformFeeMinor > 0 && (
          <div className="flex items-center justify-between py-2.5 border-b border-dashed border-border/50">
            <div className="flex items-center gap-2">
              <div className="w-1.5 h-1.5 rounded-full bg-primary shrink-0" />
              <span className="text-sm text-muted-foreground">
                Platform fee
              </span>
            </div>
            <span className="text-sm tabular-nums text-muted-foreground">
              {formatCost(platformFeeMinor)}
            </span>
          </div>
        )}

        {/* Total */}
        <div className="flex items-center justify-between pt-3 mt-1">
          <span className="text-sm font-semibold">Total</span>
          <span className="text-lg font-bold tabular-nums">
            {formatCost(totalCostMinor)}
          </span>
        </div>

        {/* Receipt ID */}
        {receiptId && (
          <div className="pt-2 mt-2 border-t">
            <span className="text-[11px] text-muted-foreground font-mono">
              {receiptId}
            </span>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
