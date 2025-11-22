import { Badge, Button } from '@ac/ui';
import { Layers, ShieldCheck, Terminal, Zap } from 'lucide-react';
import Link from 'next/link';
import type { MarketplaceHelper } from '../types';
import { HelperActions } from './helper-actions';

interface HelperHeaderProps {
    helper: MarketplaceHelper;
}

export function HelperHeader({ helper }: HelperHeaderProps) {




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
                                <div className="flex items-center gap-2">
                                    <ShieldCheck className="h-4 w-4 text-green-500" />
                                    <span>Owner {helper.manifest.owner_account_id}</span>
                                </div>
                                <div className="flex items-center gap-2">
                                    <Layers className="h-4 w-4 text-muted-foreground" />
                                    <span className="capitalize">{helper.manifest.surfaces.join(', ')}</span>
                                </div>
                            </div>
                        </div>
                    </div>
                    <div className="flex flex-col sm:flex-row items-center gap-3">
                        <HelperActions helper={helper} />
                        <Button variant="outline" size="lg" asChild className="w-full md:w-auto gap-2">
                            <Link href={`/console/helpers/${helper.id}`}>
                                <Terminal className="h-4 w-4" />
                                Test in Console
                            </Link>
                        </Button>
                    </div>
                </div>
            </div>
        </div>
    );
}
