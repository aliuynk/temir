'use client';

import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  PageHeader,
  Badge,
} from '@temir/ui';
import { ArrowRight, CheckCircle2 } from 'lucide-react';
import Link from 'next/link';

import { SlackIcon, useHasSlackInstallation } from '@/features/slack';

/**
 * Integrations Hub Page
 *
 * Lists all available integrations with their connection status.
 * Route: /console/integrations
 */
export default function IntegrationsPage() {
  return (
    <div className="space-y-8">
      <PageHeader
        title="Integrations"
        description="Connect external services to run helpers from multiple surfaces."
      />

      <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
        <SlackIntegrationCard />
        <NotionIntegrationCard />
        <ComingSoonCard title="Zapier" description="Coming soon" />
      </div>
    </div>
  );
}

/**
 * Slack Integration Card
 */
function SlackIntegrationCard() {
  const { hasInstallation, isLoading } = useHasSlackInstallation();

  return (
    <Link href="/console/integrations/slack">
      <Card className="group hover:border-primary/50 transition-colors cursor-pointer h-full">
        <CardHeader className="pb-3">
          <div className="flex items-center justify-between">
            <div className="flex h-12 w-12 items-center justify-center rounded-lg bg-[#4A154B]">
              <SlackIcon className="h-6 w-6 text-white" />
            </div>
            {!isLoading && hasInstallation && (
              <Badge variant="outline" className="text-green-600 border-green-600">
                <CheckCircle2 className="h-3 w-3 mr-1" />
                Connected
              </Badge>
            )}
          </div>
        </CardHeader>
        <CardContent>
          <div className="flex items-center justify-between">
            <div>
              <CardTitle className="text-lg">Slack</CardTitle>
              <CardDescription className="text-sm mt-1">
                Run helpers via slash commands and @mentions
              </CardDescription>
            </div>
            <ArrowRight className="h-4 w-4 text-muted-foreground opacity-0 group-hover:opacity-100 transition-opacity" />
          </div>
        </CardContent>
      </Card>
    </Link>
  );
}

/**
 * Notion Integration Card (Coming Soon)
 */
function NotionIntegrationCard() {
  return (
    <Card className="opacity-60">
      <CardHeader className="pb-3">
        <div className="flex items-center justify-between">
          <div className="flex h-12 w-12 items-center justify-center rounded-lg bg-black">
            <svg className="h-6 w-6 text-white" viewBox="0 0 24 24" fill="currentColor">
              <path d="M4.459 4.208c.746.606 1.026.56 2.428.466l13.215-.793c.28 0 .047-.28-.046-.326L17.86 1.968c-.42-.326-.98-.7-2.055-.607L3.01 2.295c-.466.046-.56.28-.374.466l1.823 1.447zm.793 3.08v13.904c0 .747.373 1.027 1.214.98l14.523-.84c.841-.046.935-.56.935-1.167V6.354c0-.606-.233-.933-.748-.886l-15.177.887c-.56.047-.747.327-.747.933zm14.337.745c.093.42 0 .84-.42.888l-.7.14v10.264c-.608.327-1.168.514-1.635.514-.748 0-.935-.234-1.495-.933l-4.577-7.186v6.952l1.448.327s0 .84-1.168.84l-3.22.187c-.094-.187 0-.653.327-.746l.84-.233V9.854L7.822 9.76c-.094-.42.14-1.026.793-1.073l3.454-.233 4.763 7.28v-6.44l-1.215-.14c-.093-.514.28-.886.747-.933l3.222-.187zm-12.292-5.46L21.16 1.502c1.401-.14 1.774-.046 2.661.606l1.834 1.307c.187.14.234.326.047.466l-15.13.907-1.354-1.12c-.187-.14-.047-.42.28-.466-.327-.374.28-.7.093-.56z" />
            </svg>
          </div>
          <Badge variant="secondary">Coming Soon</Badge>
        </div>
      </CardHeader>
      <CardContent>
        <CardTitle className="text-lg">Notion</CardTitle>
        <CardDescription className="text-sm mt-1">
          Embed helpers in Notion pages and databases
        </CardDescription>
      </CardContent>
    </Card>
  );
}

/**
 * Coming Soon Placeholder Card
 */
function ComingSoonCard({ title, description }: { title: string; description: string }) {
  return (
    <Card className="opacity-40 border-dashed">
      <CardHeader className="pb-3">
        <div className="flex h-12 w-12 items-center justify-center rounded-lg bg-muted">
          <span className="text-2xl">🔌</span>
        </div>
      </CardHeader>
      <CardContent>
        <CardTitle className="text-lg">{title}</CardTitle>
        <CardDescription className="text-sm mt-1">{description}</CardDescription>
      </CardContent>
    </Card>
  );
}
