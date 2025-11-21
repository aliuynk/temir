import { Badge, Card, CardContent, CardHeader, CardTitle } from '@ac/ui';
import ReactMarkdown from 'react-markdown';
import type { MarketplaceHelper } from '../types';

interface HelperOverviewProps {
    helper: MarketplaceHelper;
}

export function HelperOverview({ helper }: HelperOverviewProps) {
    return (
        <div className="grid gap-6 md:grid-cols-3">
            <div className="md:col-span-2 space-y-6">
                <Card>
                    <CardHeader>
                        <CardTitle>About this Helper</CardTitle>
                    </CardHeader>
                    <CardContent className="prose prose-sm dark:prose-invert max-w-none">
                        <ReactMarkdown>
                            {helper.manifest.long_description || helper.description}
                        </ReactMarkdown>
                    </CardContent>
                </Card>
            </div>
            <div className="space-y-6">
                <Card>
                    <CardHeader>
                        <CardTitle className="text-sm font-medium">Categories</CardTitle>
                    </CardHeader>
                    <CardContent className="flex flex-wrap gap-2">
                        {helper.categories.map((cat) => (
                            <Badge key={cat} variant="secondary">
                                {cat}
                            </Badge>
                        ))}
                    </CardContent>
                </Card>
                <Card>
                    <CardHeader>
                        <CardTitle className="text-sm font-medium">Pricing</CardTitle>
                    </CardHeader>
                    <CardContent>
                        <div className="text-2xl font-bold capitalize">
                            {renderPricing(helper)}
                        </div>
                    </CardContent>
                </Card>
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
