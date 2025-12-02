'use client';

import { useAuth } from '@clerk/nextjs';
import { useRouter } from 'next/navigation';
import { useState } from 'react';

import { createInstall, listInstalls } from '@ac/api-client';
import {
    Button,
    Card,
    CardContent,
    CardDescription,
    CardHeader,
    CardTitle,
} from '@ac/ui';
import {
    ArrowRight,
    Check,
    Code,
    Globe,
    Layers,
    Loader2,
    MessageSquare,
    Puzzle,
    Terminal,
} from 'lucide-react';
import Link from 'next/link';

import { useAuthStore } from '@/stores';
import type { MarketplaceHelper } from '../types';

interface DeploymentOptionsProps {
  helper: MarketplaceHelper;
}

/**
 * Clean deployment options with logical grouping.
 */
export function DeploymentOptions({ helper }: DeploymentOptionsProps) {
  const surfaces = helper.manifest.surfaces as string[];
  const groups = groupDeploymentOptions(surfaces, helper.id);

  const hasAnyOptions = groups.some((g) => g.options.length > 0);
  if (!hasAnyOptions) return null;

  return (
    <Card>
      <CardHeader>
        <CardTitle>Deploy</CardTitle>
        <CardDescription>Choose how to use this helper</CardDescription>
      </CardHeader>
      <CardContent className="space-y-6">
        {groups.map(
          (group) =>
            group.options.length > 0 && (
              <div key={group.id}>
                <p className="text-xs font-medium text-muted-foreground uppercase tracking-wider mb-3">
                  {group.label}
                </p>
                <div className="divide-y rounded-lg border">
                  {group.options.map((option) => (
                    <DeploymentRow key={option.id} option={option} helper={helper} />
                  ))}
                </div>
              </div>
            ),
        )}
      </CardContent>
    </Card>
  );
}

interface DeploymentOption {
  id: string;
  surface: string;
  icon: React.ComponentType<{ className?: string }>;
  title: string;
  description: string;
  action: 'install' | 'link';
  href?: string;
}

interface DeploymentGroup {
  id: string;
  label: string;
  options: DeploymentOption[];
}

function groupDeploymentOptions(surfaces: string[], helperId: string): DeploymentGroup[] {
  const allOptions: Record<string, DeploymentOption> = {
    console: {
      id: 'console',
      surface: 'console',
      icon: Terminal,
      title: 'Console',
      description: 'Run and debug directly',
      action: 'link',
      href: `/console/helpers/${helperId}`,
    },
    slack: {
      id: 'slack',
      surface: 'slack',
      icon: MessageSquare,
      title: 'Slack',
      description: 'Trigger from channels and DMs',
      action: 'link',
      href: `/console/integrations/slack?helper=${helperId}`,
    },
    notion: {
      id: 'notion',
      surface: 'notion',
      icon: Layers,
      title: 'Notion',
      description: 'Connect to databases and pages',
      action: 'link',
      href: `/console/integrations/notion?helper=${helperId}`,
    },
    hosted: {
      id: 'hosted',
      surface: 'hosted',
      icon: Globe,
      title: 'Hosted App',
      description: 'Deploy as a standalone web app',
      action: 'install',
    },
    embed: {
      id: 'embed',
      surface: 'embed',
      icon: Puzzle,
      title: 'Embed Widget',
      description: 'Add to your website',
      action: 'install',
    },
    api: {
      id: 'api',
      surface: 'api',
      icon: Code,
      title: 'API',
      description: 'Call programmatically',
      action: 'install',
    },
  };

  const groups: DeploymentGroup[] = [
    {
      id: 'internal',
      label: 'Internal Tools',
      options: ['console'].filter((s) => surfaces.includes(s)).map((s) => allOptions[s]!),
    },
    {
      id: 'enduser',
      label: 'End-User Surfaces',
      options: ['hosted', 'embed', 'api'].filter((s) => surfaces.includes(s)).map((s) => allOptions[s]!),
    },
    {
      id: 'integrations',
      label: 'Integrations',
      options: ['slack', 'notion'].filter((s) => surfaces.includes(s)).map((s) => allOptions[s]!),
    },
  ];

  return groups;
}

function DeploymentRow({
  option,
  helper,
}: {
  option: DeploymentOption;
  helper: MarketplaceHelper;
}) {
  const Icon = option.icon;

  if (option.action === 'link' && option.href) {
    return (
      <Link
        href={option.href}
        className="flex items-center justify-between p-4 group hover:bg-muted/50 transition-colors"
      >
        <div className="flex items-center gap-4">
          <div className="flex h-9 w-9 items-center justify-center rounded-md bg-muted text-muted-foreground group-hover:text-foreground transition-colors">
            <Icon className="h-4 w-4" />
          </div>
          <div>
            <p className="text-sm font-medium">{option.title}</p>
            <p className="text-xs text-muted-foreground">{option.description}</p>
          </div>
        </div>
        <ArrowRight className="h-4 w-4 text-muted-foreground group-hover:text-foreground transition-colors" />
      </Link>
    );
  }

  return <InstallRow option={option} helper={helper} />;
}

function InstallRow({
  option,
  helper,
}: {
  option: DeploymentOption;
  helper: MarketplaceHelper;
}) {
  const { isSignedIn, getToken } = useAuth();
  const router = useRouter();
  const { currentTenant } = useAuthStore();

  const [loading, setLoading] = useState(false);
  const [installed, setInstalled] = useState(false);

  const Icon = option.icon;

  const handleInstall = async () => {
    if (!isSignedIn) {
      router.push(`/sign-in?redirect_url=${encodeURIComponent(window.location.pathname)}`);
      return;
    }

    if (!currentTenant) {
      router.push('/onboarding');
      return;
    }

    setLoading(true);

    try {
      const token = await getToken();
      if (!token) return;

      const { data: existing } = await listInstalls(
        {
          tenantId: currentTenant.id,
          helperId: helper.id,
          surface: option.surface,
        },
        {
          headers: {
            Authorization: `Bearer ${token}`,
          },
        },
      );

      const installs = existing.installs ?? [];
      if (installs.length > 0) {
        setInstalled(true);
        return;
      }

      await createInstall(
        {
          helperId: helper.id,
          surface: option.surface,
        },
        {
          tenantId: currentTenant.id,
        },
        {
          headers: {
            Authorization: `Bearer ${token}`,
          },
        },
      );
      setInstalled(true);
    } catch (err) {
      console.error('Install failed:', err);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="flex items-center justify-between p-4">
      <div className="flex items-center gap-4">
        <div className="flex h-9 w-9 items-center justify-center rounded-md bg-muted text-muted-foreground">
          <Icon className="h-4 w-4" />
        </div>
        <div>
          <p className="text-sm font-medium">{option.title}</p>
          <p className="text-xs text-muted-foreground">
            {installed ? (
              <span className="text-green-600 dark:text-green-400">
                Installed for this workspace
              </span>
            ) : (
              option.description
            )}
          </p>
        </div>
      </div>
      <Button
        variant={installed ? 'ghost' : 'outline'}
        size="sm"
        onClick={handleInstall}
        disabled={loading || installed}
        className="min-w-[70px]"
      >
        {loading ? (
          <Loader2 className="h-4 w-4 animate-spin" />
        ) : installed ? (
          <>
            <Check className="h-4 w-4 text-green-500" />
          </>
        ) : (
          'Add'
        )}
      </Button>
    </div>
  );
}
