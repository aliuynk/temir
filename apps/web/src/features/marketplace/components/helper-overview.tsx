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
                        <div className="text-2xl font-bold">
                            {helper.price.amount === 0 ? (
                                'Free'
                            ) : (
                                <>
                                    ${helper.price.amount.toFixed(2)}
                                    <span className="text-sm font-normal text-muted-foreground">
                                        {' '}
                                        / {helper.price.model === 'per_run' ? 'run' : 'month'}
                                    </span>
                                </>
                            )}
                        </div>
                    </CardContent>
                </Card>
            </div>
        </div>
    );
}
