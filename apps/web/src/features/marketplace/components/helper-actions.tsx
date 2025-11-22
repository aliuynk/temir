'use client';

import { Button } from '@ac/ui';
import { Code, ExternalLink, FileText, Slack } from 'lucide-react';
import { useState } from 'react';
import type { MarketplaceHelper } from '../types';

interface HelperActionsProps {
    helper: MarketplaceHelper;
}

export function HelperActions({ helper }: HelperActionsProps) {
    const [copied, setCopied] = useState(false);
    const primarySurface = helper.manifest.surfaces[0];

    const handleCopyApiKey = async () => {
        // In a real app, this might fetch a key or just copy the ID for now
        await navigator.clipboard.writeText(helper.id);
        setCopied(true);
        setTimeout(() => setCopied(false), 2000);
    };

    const handleOpenApp = () => {
        // Mock URL for now
        window.open(`https://app.agentcommons.com/run/${helper.id}`, '_blank');
    };

    switch (primarySurface) {
        case 'slack':
            return (
                <Button
                    size="lg"
                    className="w-full md:w-auto gap-2 bg-[#4A154B] hover:bg-[#4A154B]/90 text-white border-0"
                    onClick={() => window.open('https://slack.com/oauth/v2/authorize', '_blank')}
                >
                    <Slack className="h-4 w-4" />
                    Add to Slack
                </Button>
            );
        case 'notion':
            return (
                <Button
                    size="lg"
                    className="w-full md:w-auto gap-2 bg-foreground text-background hover:bg-foreground/90"
                    onClick={() => window.open('https://api.notion.com/v1/oauth/authorize', '_blank')}
                >
                    <FileText className="h-4 w-4" />
                    Connect Notion
                </Button>
            );
        case 'hosted':
            return (
                <Button size="lg" className="w-full md:w-auto gap-2" onClick={handleOpenApp}>
                    <ExternalLink className="h-4 w-4" />
                    Open App
                </Button>
            );
        case 'api':
        default:
            return (
                <Button
                    size="lg"
                    className="w-full md:w-auto gap-2"
                    onClick={handleCopyApiKey}
                >
                    <Code className="h-4 w-4" />
                    {copied ? 'Copied ID!' : 'Get API Key'}
                </Button>
            );
    }
}
