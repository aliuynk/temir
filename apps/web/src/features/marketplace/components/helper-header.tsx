import { Badge, Button } from '@ac/ui';
import { Code, ExternalLink, FileText, ShieldCheck, Slack, Star, Terminal, Zap } from 'lucide-react';
import type { MarketplaceHelper } from '../types';

interface HelperHeaderProps {
    helper: MarketplaceHelper;
}

export function HelperHeader({ helper }: HelperHeaderProps) {
    const primarySurface = helper.manifest.surfaces[0];

    const renderPrimaryAction = () => {
        switch (primarySurface) {
            case 'slack':
                return (
                    <Button size="lg" className="w-full md:w-auto gap-2 bg-[#4A154B] hover:bg-[#4A154B]/90 text-white border-0">
                        <Slack className="h-4 w-4" />
                        Add to Slack
                    </Button>
                );
            case 'notion':
                return (
                    <Button size="lg" className="w-full md:w-auto gap-2 bg-foreground text-background hover:bg-foreground/90">
                        <FileText className="h-4 w-4" />
                        Connect Notion
                    </Button>
                );
            case 'hosted':
                return (
                    <Button size="lg" className="w-full md:w-auto gap-2">
                        <ExternalLink className="h-4 w-4" />
                        Open App
                    </Button>
                );
            case 'api':
            default:
                return (
                    <Button size="lg" className="w-full md:w-auto gap-2">
                        <Code className="h-4 w-4" />
                        Get API Key
                    </Button>
                );
        }
    };

    return (
        <div className="border-b bg-card">
            <div className="container py-8 md:py-12">
                <div className="flex flex-col gap-6 md:flex-row md:items-start md:justify-between">
                    <div className="flex gap-6">
                        <div className="flex h-20 w-20 shrink-0 items-center justify-center rounded-2xl bg-primary/10 text-primary">
                            <Zap className="h-10 w-10" />
                        </div>
                        <div className="space-y-2">
                            <div className="flex items-center gap-3">
                                <h1 className="font-heading text-3xl font-bold tracking-tight sm:text-4xl">
                                    {helper.name}
                                </h1>
                                <Badge variant="secondary" className="font-mono">
                                    v{helper.version}
                                </Badge>
                            </div>
                            <div className="flex flex-wrap items-center gap-4 text-sm text-muted-foreground">
                                <div className="flex items-center gap-1">
                                    <ShieldCheck className="h-4 w-4 text-green-500" />
                                    <span>Verified by {helper.owner}</span>
                                </div>
                                <div className="flex items-center gap-1">
                                    <Star className="h-4 w-4 fill-amber-500 text-amber-500" />
                                    <span className="font-medium text-foreground">{helper.stats.rating}</span>
                                    <span>({helper.stats.runs.toLocaleString()} runs)</span>
                                </div>
                            </div>
                        </div>
                    </div>
                    <div className="flex flex-col sm:flex-row items-center gap-3">
                        {renderPrimaryAction()}
                        <Button variant="outline" size="lg" className="w-full md:w-auto gap-2">
                            <Terminal className="h-4 w-4" />
                            Test in Console
                        </Button>
                    </div>
                </div>
            </div>
        </div>
    );
}
