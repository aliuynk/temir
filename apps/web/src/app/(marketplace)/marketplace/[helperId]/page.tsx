'use client';

import { Button, Tabs, TabsContent, TabsList, TabsTrigger } from '@ac/ui';
import { ArrowLeft } from 'lucide-react';
import Link from 'next/link';
import { notFound, useParams } from 'next/navigation';
import { useEffect, useState } from 'react';
import { HelperHeader } from '../../../../features/marketplace/components/helper-header';
import { HelperOverview } from '../../../../features/marketplace/components/helper-overview';
import { HelperSpecs } from '../../../../features/marketplace/components/helper-specs';
import { getMarketplaceHelper } from '../../../../features/marketplace/data/mock-marketplace';
import type { MarketplaceHelper } from '../../../../features/marketplace/types';

export default function HelperPage() {
    const params = useParams();
    const helperId = params.helperId as string;
    const [helper, setHelper] = useState<MarketplaceHelper | null>(null);
    const [isLoading, setIsLoading] = useState(true);

    useEffect(() => {
        const fetchData = async () => {
            if (!helperId) return;

            setIsLoading(true);
            try {
                const data = await getMarketplaceHelper(helperId);
                if (!data) {
                    notFound();
                }
                setHelper(data);
            } catch (error) {
                console.error('Failed to fetch helper:', error);
            } finally {
                setIsLoading(false);
            }
        };
        fetchData();
    }, [helperId]);

    if (isLoading) {
        return (
            <div className="container py-12">
                <div className="animate-pulse space-y-8">
                    <div className="h-32 rounded-xl bg-muted" />
                    <div className="h-64 rounded-xl bg-muted" />
                </div>
            </div>
        );
    }

    if (!helper) return null;

    return (
        <div className="min-h-screen bg-background pb-12">
            <div className="container py-4">
                <Button variant="ghost" size="sm" asChild className="gap-2">
                    <Link href="/">
                        <ArrowLeft className="h-4 w-4" />
                        Back to Marketplace
                    </Link>
                </Button>
            </div>

            <HelperHeader helper={helper} />

            <div className="container py-8">
                <Tabs defaultValue="overview" className="space-y-8">
                    <TabsList>
                        <TabsTrigger value="overview">Overview</TabsTrigger>
                        <TabsTrigger value="specs">Specs</TabsTrigger>
                        <TabsTrigger value="json">JSON</TabsTrigger>
                    </TabsList>

                    <TabsContent value="overview">
                        <HelperOverview helper={helper} />
                    </TabsContent>

                    <TabsContent value="specs">
                        <HelperSpecs helper={helper} />
                    </TabsContent>

                    <TabsContent value="json">
                        <div className="rounded-xl border bg-muted p-6">
                            <pre className="overflow-auto text-xs font-mono">
                                {JSON.stringify(helper.manifest, null, 2)}
                            </pre>
                        </div>
                    </TabsContent>
                </Tabs>
            </div>
        </div>
    );
}
