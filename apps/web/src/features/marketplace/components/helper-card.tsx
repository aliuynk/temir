'use client';

import { Badge, Button, Card, CardContent, CardHeader, CardTitle } from '@temir/ui';
import { motion } from 'framer-motion';
import { Zap } from 'lucide-react';
import Link from 'next/link';

import type { MarketplaceHelper } from '../types';
import { getSurfaceInfo } from './surface-capabilities';

interface HelperCardProps {
  helper: MarketplaceHelper;
  detailsBasePath?: string;
}

const MotionCard = motion(Card);

export function HelperCard({ helper, detailsBasePath = '/marketplace' }: HelperCardProps) {
  const surfaces = helper.manifest.surfaces as string[];

  return (
    <MotionCard
      initial={{ opacity: 0, y: 20 }}
      animate={{ opacity: 1, y: 0 }}
      whileHover={{ y: -4, transition: { duration: 0.2 } }}
      className="group flex h-full flex-col overflow-hidden transition-shadow hover:shadow-lg"
    >
      <CardHeader className="pb-3">
        <div className="flex items-start justify-between">
          <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-primary/10 text-primary">
            <Zap className="h-5 w-5" />
          </div>
          <Badge variant="outline" className="font-mono text-xs">
            v{helper.version}
          </Badge>
        </div>
        <CardTitle className="mt-3 line-clamp-1 text-lg">{helper.name}</CardTitle>
        <p className="text-xs text-muted-foreground">{formatSurfaces(surfaces)}</p>
      </CardHeader>
      <CardContent className="flex flex-1 flex-col gap-4">
        <p className="line-clamp-2 flex-1 text-sm text-muted-foreground">{helper.description}</p>

        <div className="flex flex-wrap gap-1.5">
          {helper.categories.slice(0, 2).map((cat) => (
            <Badge key={cat} variant="secondary" className="text-xs font-normal">
              {cat}
            </Badge>
          ))}
          {helper.categories.length > 2 && (
            <Badge variant="secondary" className="text-xs font-normal">
              +{helper.categories.length - 2}
            </Badge>
          )}
        </div>

        <Button asChild className="w-full">
          <Link href={`${detailsBasePath}/${helper.id}`}>View</Link>
        </Button>
      </CardContent>
    </MotionCard>
  );
}

function formatSurfaces(surfaces: string[]): string {
  if (surfaces.length === 0) return '';
  if (surfaces.length <= 3) {
    return surfaces.map((s) => getSurfaceInfo(s).shortLabel).join(' · ');
  }
  // "Console, Slack & +2 more"
  const first = getSurfaceInfo(surfaces[0]!).shortLabel;
  const second = getSurfaceInfo(surfaces[1]!).shortLabel;
  return `${first}, ${second} & +${surfaces.length - 2} more`;
}
