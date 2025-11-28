'use client';

import { Badge, Button } from '@ac/ui';
import { ArrowRight, ShieldCheck, Zap } from 'lucide-react';
import Link from 'next/link';
import type { MarketplaceHelper } from '../types';
import { getSurfaceInfo } from './surface-capabilities';

interface HelperHeaderProps {
  helper: MarketplaceHelper;
}

export function HelperHeader({ helper }: HelperHeaderProps) {
  const surfaces = helper.manifest.surfaces as string[];
  const hasConsole = surfaces.includes('console');

  return (
    <div className="border-b bg-card">
      <div className="container py-8 md:py-12">
        <div className="flex flex-col gap-6 md:flex-row md:items-start md:justify-between">
          {/* Left: Helper Info */}
          <div className="flex gap-5">
            <div className="flex h-16 w-16 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary">
              <Zap className="h-8 w-8" />
            </div>
            <div className="space-y-2">
              <div className="flex items-center gap-3">
                <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">
                  {helper.name}
                </h1>
                <Badge variant="outline" className="font-mono text-xs">
                  v{helper.version}
                </Badge>
              </div>
              <div className="flex items-center gap-4 text-sm text-muted-foreground">
                <span className="flex items-center gap-1.5">
                  <ShieldCheck className="h-4 w-4 text-green-500" />
                  {helper.manifest.owner_account_id}
                </span>
                <span className="text-border">•</span>
                <span>{formatSurfaces(surfaces)}</span>
              </div>
            </div>
          </div>

          {/* Right: Primary CTA */}
          <div className="flex items-center gap-3">
            {hasConsole && (
              <Button asChild size="lg">
                <Link href={`/console/helpers/${helper.id}`}>
                  Try in Console
                  <ArrowRight className="ml-2 h-4 w-4" />
                </Link>
              </Button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

function formatSurfaces(surfaces: string[]): string {
  if (surfaces.length === 0) return '';
  if (surfaces.length === 1) return getSurfaceInfo(surfaces[0]!).label;
  if (surfaces.length === 2) {
    return `${getSurfaceInfo(surfaces[0]!).shortLabel} & ${getSurfaceInfo(surfaces[1]!).shortLabel}`;
  }
  // "Slack, Hosted & +2 more"
  const first = getSurfaceInfo(surfaces[0]!).shortLabel;
  const second = getSurfaceInfo(surfaces[1]!).shortLabel;
  return `${first}, ${second} & +${surfaces.length - 2} more`;
}
