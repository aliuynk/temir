'use client';

import { Suspense } from 'react';
import {
  Alert,
  AlertDescription,
  AlertTitle,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  PageHeader,
  Skeleton,
} from '@ac/ui';
import { AlertCircle, CheckCircle2, Hash, MessageSquare, Zap } from 'lucide-react';

import { useSlackStore } from '@/stores';
import { useSlackInstallations } from '../hooks/use-slack';
import { SlackConnectButton, SlackIcon } from './slack-connect-button';
import { InstallationCard, InstallationCardSkeleton } from './installation-card';
import { DisconnectDialog } from './disconnect-dialog';
import { AddHelperModal } from './add-helper-modal';
import { OAuthCallbackHandler } from './oauth-callback-handler';

/**
 * Slack Integration Page
 *
 * Main page for managing Slack integration.
 * Shows connected workspaces or empty state with connect button.
 */

export function SlackIntegrationPage() {
  const { oauth, openDisconnectConfirm } = useSlackStore();
  const { data, isLoading, error } = useSlackInstallations();

  const installations = data?.installations ?? [];
  const hasInstallations = installations.length > 0;

  return (
    <>
      <Suspense fallback={null}>
        <OAuthCallbackHandler />
      </Suspense>

      <div className="space-y-8">
        <PageHeader
          title="Slack Integration"
          description="Connect Slack workspaces to run helpers via slash commands and @mentions."
          actions={hasInstallations ? <SlackConnectButton variant="outline" /> : undefined}
        />

        {/* OAuth Success Alert */}
        {oauth.successTeam && (
          <Alert className="border-green-500/50 bg-green-500/10">
            <CheckCircle2 className="h-4 w-4 text-green-500" />
            <AlertTitle className="text-green-600">Connected!</AlertTitle>
            <AlertDescription className="text-green-600/80">
              Successfully connected to <strong>{oauth.successTeam}</strong>.
              Configure helpers below to get started.
            </AlertDescription>
          </Alert>
        )}

        {/* OAuth Error Alert */}
        {oauth.error && (
          <Alert variant="destructive">
            <AlertCircle className="h-4 w-4" />
            <AlertTitle>Connection Failed</AlertTitle>
            <AlertDescription>{oauth.error}</AlertDescription>
          </Alert>
        )}

        {/* Loading State */}
        {isLoading && (
          <div className="space-y-4">
            <InstallationCardSkeleton />
            <InstallationCardSkeleton />
          </div>
        )}

        {/* Error State */}
        {error && (
          <Alert variant="destructive">
            <AlertCircle className="h-4 w-4" />
            <AlertTitle>Error</AlertTitle>
            <AlertDescription>
              Failed to load Slack installations: {error.message}
            </AlertDescription>
          </Alert>
        )}

        {/* Empty State */}
        {!isLoading && !error && !hasInstallations && (
          <EmptyState />
        )}

        {/* Installations List */}
        {!isLoading && !error && hasInstallations && (
          <div className="space-y-4">
            {installations.map((installation) => (
              <InstallationCard
                key={installation.slackInstallationId}
                installationId={installation.slackInstallationId}
                teamName={installation.teamName}
                teamId={installation.teamId}
                isActive={installation.isActive}
                onDisconnect={() => openDisconnectConfirm(installation.slackInstallationId)}
              />
            ))}
          </div>
        )}

        {/* Feature Overview (always show when has installations) */}
        {hasInstallations && <FeatureOverview />}

        {/* Dialogs */}
        <DisconnectDialog />
        <AddHelperModal />
      </div>
    </>
  );
}

/**
 * Empty State Component
 */
function EmptyState() {
  return (
    <Card className="border-dashed">
      <CardContent className="flex flex-col items-center justify-center py-16">
        <div className="flex h-16 w-16 items-center justify-center rounded-full bg-[#4A154B]/10 mb-6">
          <SlackIcon className="h-8 w-8 text-[#4A154B]" />
        </div>
        <h3 className="text-xl font-semibold mb-2">Connect Slack</h3>
        <p className="text-muted-foreground text-center max-w-md mb-6">
          Enable your team to run AI helpers directly from Slack using slash commands
          and @mentions. Results are delivered right in your channels.
        </p>
        <SlackConnectButton size="lg" />

        <div className="grid grid-cols-1 md:grid-cols-3 gap-6 mt-12 w-full max-w-2xl">
          <FeatureCard
            icon={<Hash className="h-5 w-5" />}
            title="Slash Commands"
            description="Run helpers with /commands from any channel"
          />
          <FeatureCard
            icon={<MessageSquare className="h-5 w-5" />}
            title="@Mentions"
            description="Ask questions by mentioning the bot"
          />
          <FeatureCard
            icon={<Zap className="h-5 w-5" />}
            title="Instant Results"
            description="Get AI responses right in your threads"
          />
        </div>
      </CardContent>
    </Card>
  );
}

/**
 * Feature Card Component
 */
interface FeatureCardProps {
  icon: React.ReactNode;
  title: string;
  description: string;
}

function FeatureCard({ icon, title, description }: FeatureCardProps) {
  return (
    <div className="text-center">
      <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-primary/10 text-primary mx-auto mb-3">
        {icon}
      </div>
      <h4 className="font-medium text-sm">{title}</h4>
      <p className="text-xs text-muted-foreground mt-1">{description}</p>
    </div>
  );
}

/**
 * Feature Overview (for users with installations)
 */
function FeatureOverview() {
  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">How It Works</CardTitle>
        <CardDescription>
          Once configured, your team can use these features in Slack.
        </CardDescription>
      </CardHeader>
      <CardContent className="grid gap-4 md:grid-cols-3">
        <div className="space-y-2">
          <h4 className="font-medium text-sm flex items-center gap-2">
            <Hash className="h-4 w-4 text-muted-foreground" />
            Slash Commands
          </h4>
          <p className="text-xs text-muted-foreground">
            Type <code className="px-1 py-0.5 rounded bg-muted">/your-command</code> followed
            by your input. The helper will process it and respond in the channel.
          </p>
        </div>
        <div className="space-y-2">
          <h4 className="font-medium text-sm flex items-center gap-2">
            <MessageSquare className="h-4 w-4 text-muted-foreground" />
            @Mentions
          </h4>
          <p className="text-xs text-muted-foreground">
            Mention the bot like <code className="px-1 py-0.5 rounded bg-muted">@AgentCommons</code> in
            any channel or thread to trigger the default helper.
          </p>
        </div>
        <div className="space-y-2">
          <h4 className="font-medium text-sm flex items-center gap-2">
            <Zap className="h-4 w-4 text-muted-foreground" />
            Direct Messages
          </h4>
          <p className="text-xs text-muted-foreground">
            Message the bot directly for a private conversation with the default helper.
          </p>
        </div>
      </CardContent>
    </Card>
  );
}


