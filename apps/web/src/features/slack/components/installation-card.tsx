'use client';

import { useState } from 'react';
import {
  Badge,
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
  Skeleton,
} from '@ac/ui';
import {
  CheckCircle2,
  ChevronDown,
  ExternalLink,
  Hash,
  MoreVertical,
  Plus,
  Settings,
  Trash2,
  Unplug,
} from 'lucide-react';
import { formatSlashCommand, type SlackHelperConfig } from '@ac/api-client';
import { useSlackStore } from '@/stores';
import { useSlackInstallation } from '../hooks/use-slack';

/**
 * Installation Card
 *
 * Displays a Slack workspace installation with its configured helpers.
 * Provides actions for managing the installation and helpers.
 */

interface InstallationCardProps {
  installationId: string;
  teamName: string;
  teamId: string;
  isActive: boolean;
  onDisconnect?: () => void;
  onConfigureHelper?: (installationId: string) => void;
}

export function InstallationCard({
  installationId,
  teamName,
  teamId,
  isActive,
  onDisconnect,
  onConfigureHelper,
}: InstallationCardProps) {
  const [isExpanded, setIsExpanded] = useState(false);
  const { data, isLoading } = useSlackInstallation(isExpanded ? installationId : null);
  const { openAddHelperModal, selectInstallation } = useSlackStore();

  const helpers = data?.helpers ?? [];

  const handleAddHelper = () => {
    selectInstallation(installationId);
    openAddHelperModal();
    onConfigureHelper?.(installationId);
  };

  return (
    <Card className={!isActive ? 'opacity-60' : ''}>
      <CardHeader className="pb-3">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="flex h-12 w-12 items-center justify-center rounded-lg bg-[#4A154B] text-white font-bold text-lg">
              {teamName.charAt(0).toUpperCase()}
            </div>
            <div>
              <CardTitle className="text-lg flex items-center gap-2">
                {teamName}
                {isActive ? (
                  <Badge variant="outline" className="text-green-600 border-green-600">
                    <CheckCircle2 className="h-3 w-3 mr-1" />
                    Connected
                  </Badge>
                ) : (
                  <Badge variant="secondary">Disconnected</Badge>
                )}
              </CardTitle>
              <CardDescription className="font-mono text-xs">
                {teamId}
              </CardDescription>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <Button
              variant="outline"
              size="sm"
              onClick={() => setIsExpanded(!isExpanded)}
            >
              {isExpanded ? 'Collapse' : 'Manage'}
              <ChevronDown
                className={`h-4 w-4 ml-1 transition-transform ${isExpanded ? 'rotate-180' : ''}`}
              />
            </Button>

            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button variant="ghost" size="icon">
                  <MoreVertical className="h-4 w-4" />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end">
                <DropdownMenuItem onClick={handleAddHelper}>
                  <Plus className="h-4 w-4 mr-2" />
                  Add Helper
                </DropdownMenuItem>
                <DropdownMenuItem asChild>
                  <a
                    href={`https://app.slack.com/client/${teamId}`}
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    <ExternalLink className="h-4 w-4 mr-2" />
                    Open in Slack
                  </a>
                </DropdownMenuItem>
                <DropdownMenuSeparator />
                <DropdownMenuItem
                  className="text-destructive focus:text-destructive"
                  onClick={onDisconnect}
                >
                  <Unplug className="h-4 w-4 mr-2" />
                  Disconnect
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        </div>
      </CardHeader>

      {isExpanded && (
        <CardContent className="pt-0">
          <div className="border-t pt-4">
            <div className="flex items-center justify-between mb-4">
              <h4 className="text-sm font-medium">Configured Helpers</h4>
              <Button variant="outline" size="sm" onClick={handleAddHelper}>
                <Plus className="h-4 w-4 mr-1" />
                Add Helper
              </Button>
            </div>

            {isLoading ? (
              <div className="space-y-3">
                <Skeleton className="h-16 w-full" />
                <Skeleton className="h-16 w-full" />
              </div>
            ) : helpers.length === 0 ? (
              <div className="text-center py-8 text-muted-foreground">
                <Settings className="h-8 w-8 mx-auto mb-2 opacity-50" />
                <p className="text-sm">No helpers configured</p>
                <p className="text-xs mt-1">
                  Add a helper to enable slash commands and interactions.
                </p>
              </div>
            ) : (
              <div className="space-y-3">
                {helpers.map((helper) => (
                  <HelperConfigRow
                    key={helper.slackHelperInstallId}
                    helper={helper}
                    installationId={installationId}
                  />
                ))}
              </div>
            )}
          </div>
        </CardContent>
      )}
    </Card>
  );
}

/**
 * Helper Configuration Row
 */
interface HelperConfigRowProps {
  helper: SlackHelperConfig;
  installationId: string;
}

function HelperConfigRow({ helper, installationId }: HelperConfigRowProps) {
  const { startEditingHelper } = useSlackStore();

  return (
    <div className="flex items-center justify-between p-3 rounded-lg border bg-muted/30">
      <div className="flex items-center gap-3">
        <div className="flex h-10 w-10 items-center justify-center rounded-md bg-primary/10">
          <Hash className="h-5 w-5 text-primary" />
        </div>
        <div>
          <p className="font-medium text-sm">{helper.helperId}</p>
          <div className="flex items-center gap-2 text-xs text-muted-foreground">
            {helper.slashCommand ? (
              <code className="px-1.5 py-0.5 rounded bg-muted">
                {formatSlashCommand(helper.slashCommand)}
              </code>
            ) : (
              <span>No slash command</span>
            )}
            {helper.isDefault && (
              <Badge variant="secondary" className="text-xs">
                Default
              </Badge>
            )}
          </div>
        </div>
      </div>

      <div className="flex items-center gap-2">
        <Button
          variant="ghost"
          size="sm"
          onClick={() => startEditingHelper(helper.slackHelperInstallId, helper)}
        >
          <Settings className="h-4 w-4" />
        </Button>
        <Button variant="ghost" size="sm" className="text-destructive">
          <Trash2 className="h-4 w-4" />
        </Button>
      </div>
    </div>
  );
}

/**
 * Skeleton loader for installation cards.
 */
export function InstallationCardSkeleton() {
  return (
    <Card>
      <CardHeader className="pb-3">
        <div className="flex items-center gap-3">
          <Skeleton className="h-12 w-12 rounded-lg" />
          <div className="space-y-2">
            <Skeleton className="h-5 w-32" />
            <Skeleton className="h-3 w-24" />
          </div>
        </div>
      </CardHeader>
    </Card>
  );
}


