import { Badge, Button, Card, CardContent, CardHeader, CardTitle, Separator } from '@ac/ui';
import { ArrowLeft, Check, Share2, Shield, Zap } from 'lucide-react';
import Link from 'next/link';
import type { MarketplaceHelper } from '../types';

interface HelperDetailsProps {
    helper: MarketplaceHelper;
}

export function HelperDetails({ helper }: HelperDetailsProps) {
    return (
        <div className="container py-8 md:py-12 lg:py-16">
            <Link
                href="/"
                className="mb-8 inline-flex items-center text-sm font-medium text-muted-foreground hover:text-foreground"
            >
                <ArrowLeft className="mr-2 h-4 w-4" />
                Back to Marketplace
            </Link>

            <div className="grid gap-8 lg:grid-cols-3">
                {/* Main Content */}
                <div className="lg:col-span-2 space-y-8">
                    <div>
                        <div className="flex items-center gap-4 mb-4">
                            <div className="flex h-16 w-16 items-center justify-center rounded-xl bg-primary/10 text-primary">
                                <Zap className="h-8 w-8" />
                            </div>
                            <div>
                                <h1 className="text-3xl font-bold tracking-tight">{helper.name}</h1>
                                <div className="flex items-center gap-2 text-muted-foreground mt-1">
                                    <span>Publisher {helper.manifest.owner_account_id}</span>
                                    <span>•</span>
                                    <Badge variant="secondary" className="font-mono text-xs">
                                        v{helper.version}
                                    </Badge>
                                </div>
                            </div>
                        </div>
                        <p className="text-xl text-muted-foreground leading-relaxed">
                            {helper.description}
                        </p>
                    </div>

                    <div className="space-y-4">
                        <h2 className="text-xl font-semibold">About this Helper</h2>
                        <p className="text-muted-foreground leading-relaxed">
                            {helper.manifest.long_description || helper.description}
                        </p>
                    </div>

                    <div className="space-y-4">
                        <h2 className="text-xl font-semibold">Inputs</h2>
                        <div className="grid gap-4">
                            {helper.manifest.inputs.map((input) => (
                                <Card key={input.name}>
                                    <CardHeader className="p-4">
                                        <div className="flex items-center justify-between">
                                            <div className="font-mono text-sm font-semibold">{input.name}</div>
                                            <Badge variant="outline">{input.type}</Badge>
                                        </div>
                                    </CardHeader>
                                    <CardContent className="p-4 pt-0 text-sm text-muted-foreground">
                                        {input.description}
                                        {input.required && (
                                            <span className="ml-2 text-xs font-medium text-destructive">
                                                (Required)
                                            </span>
                                        )}
                                    </CardContent>
                                </Card>
                            ))}
                        </div>
                    </div>
                </div>

                {/* Sidebar */}
                <div className="space-y-6">
                    <Card>
                        <CardHeader>
                            <CardTitle>Get Started</CardTitle>
                        </CardHeader>
                        <CardContent className="space-y-4">
                            <div className="flex items-center justify-between">
                                <span className="text-muted-foreground">Price</span>
                                <span className="font-bold text-lg">
                                    {renderPricing(helper)}
                                </span>
                            </div>
                            <Separator />
                            <Button className="w-full" size="lg" asChild>
                                <Link href={`/console/helpers/${helper.id}`}>
                                    Run in Console
                                </Link>
                            </Button>
                            <Button variant="outline" className="w-full">
                                <Share2 className="mr-2 h-4 w-4" />
                                Share
                            </Button>
                        </CardContent>
                    </Card>

                    <Card>
                        <CardHeader>
                            <CardTitle className="text-sm font-medium">Trust & Safety</CardTitle>
                        </CardHeader>
                        <CardContent className="space-y-4">
                            <div className="flex items-start gap-3">
                                <Shield className="h-5 w-5 text-green-600 mt-0.5" />
                                <div className="space-y-1">
                                    <p className="text-sm font-medium">Verified Publisher</p>
                                    <p className="text-xs text-muted-foreground">
                                        Identity verified by Agent Commons.
                                    </p>
                                </div>
                            </div>
                            <div className="flex items-start gap-3">
                                <Check className="h-5 w-5 text-green-600 mt-0.5" />
                                <div className="space-y-1">
                                    <p className="text-sm font-medium">Malware Scanned</p>
                                    <p className="text-xs text-muted-foreground">
                                        Codebase scanned for vulnerabilities.
                                    </p>
                                </div>
                            </div>
                        </CardContent>
                    </Card>

                    <div className="space-y-2">
                        <h3 className="text-sm font-medium">Categories</h3>
                        <div className="flex flex-wrap gap-2">
                            {helper.categories.map((cat) => (
                                <Badge key={cat} variant="secondary">
                                    {cat}
                                </Badge>
                            ))}
                        </div>
                    </div>
                </div>
            </div>
        </div>
    );
}

function renderPricing(helper: MarketplaceHelper) {
    const pricing = helper.manifest.pricing;
    if (!pricing) return 'Custom';
    if (pricing.model === 'per_run') {
        return `$${(pricing.amount_minor / 100).toFixed(2)} / run`;
    }
    if (pricing.model === 'hybrid') {
        return `$${(pricing.base_minor / 100).toFixed(2)} base + $${(pricing.per_run_minor / 100).toFixed(2)} / run`;
    }
    if (pricing.model === 'credit_bucket') {
        return `$${(pricing.package_minor / 100).toFixed(2)} per package`;
    }
    return 'Custom';
}
