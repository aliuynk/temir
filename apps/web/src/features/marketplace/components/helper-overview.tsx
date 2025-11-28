'use client';

import {
  Badge,
  Button,
  Card,
  CardContent,
  CardHeader,
  CardTitle,
} from '@ac/ui';
import { ArrowRight, ExternalLink } from 'lucide-react';
import Link from 'next/link';
import ReactMarkdown from 'react-markdown';
import type { MarketplaceHelper } from '../types';
import { DeploymentOptions } from './deployment-options';

interface HelperOverviewProps {
  helper: MarketplaceHelper;
}

export function HelperOverview({ helper }: HelperOverviewProps) {
  return (
    <div className="grid gap-6 lg:grid-cols-3">
      {/* Main Content */}
      <div className="lg:col-span-2 space-y-6">
        <Card>
          <CardHeader>
            <CardTitle>About</CardTitle>
          </CardHeader>
          <CardContent className="prose prose-sm dark:prose-invert max-w-none">
            <ReactMarkdown>
              {helper.manifest.long_description || helper.description}
            </ReactMarkdown>
          </CardContent>
        </Card>

        <DeploymentOptions helper={helper} />
      </div>

      {/* Sidebar */}
      <div className="space-y-6">
        <Card>
          <CardHeader>
            <CardTitle className="text-sm">Pricing</CardTitle>
          </CardHeader>
          <CardContent>
            <p className="text-2xl font-semibold">{renderPricing(helper)}</p>
            <p className="text-sm text-muted-foreground mt-1">
              {getPricingNote(helper)}
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-sm">Categories</CardTitle>
          </CardHeader>
          <CardContent className="flex flex-wrap gap-1.5">
            {helper.categories.map((cat) => (
              <Badge key={cat} variant="secondary" className="font-normal">
                {cat}
              </Badge>
            ))}
          </CardContent>
        </Card>

        {helper.manifest.permissions && (
          <Card>
            <CardHeader>
              <CardTitle className="text-sm">Permissions</CardTitle>
            </CardHeader>
            <CardContent className="text-sm text-muted-foreground">
              <ul className="space-y-1">
                {helper.manifest.permissions.slack && (
                  <li>• Slack: {helper.manifest.permissions.slack.scopes.length} scopes</li>
                )}
                {helper.manifest.permissions.notion && (
                  <li>• Notion: {helper.manifest.permissions.notion.capabilities.length} capabilities</li>
                )}
                {helper.manifest.permissions.network && (
                  <li>• Network: {helper.manifest.permissions.network.allow_domains.length} domains</li>
                )}
              </ul>
            </CardContent>
          </Card>
        )}
      </div>
    </div>
  );
}

function renderPricing(helper: MarketplaceHelper): string {
  const pricing = helper.manifest.pricing;
  if (!pricing) return 'Custom';
  if (pricing.model === 'per_run') {
    return `$${(pricing.amount_minor / 100).toFixed(2)}/run`;
  }
  if (pricing.model === 'hybrid') {
    return `$${(pricing.base_minor / 100).toFixed(2)} + $${(pricing.per_run_minor / 100).toFixed(2)}/run`;
  }
  if (pricing.model === 'credit_bucket') {
    return `$${(pricing.package_minor / 100).toFixed(2)}/pkg`;
  }
  return 'Custom';
}

function getPricingNote(helper: MarketplaceHelper): string {
  const pricing = helper.manifest.pricing;
  if (!pricing) return 'Contact for details';
  if (pricing.model === 'per_run') return 'Pay per execution';
  if (pricing.model === 'hybrid') return 'Base + usage';
  if (pricing.model === 'credit_bucket') return `${pricing.credits} credits/pkg`;
  return '';
}
