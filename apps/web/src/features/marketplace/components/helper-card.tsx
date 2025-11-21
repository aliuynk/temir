import { Badge, Button, Card, CardContent, CardHeader, CardTitle } from '@ac/ui';
import { Layers, Zap } from 'lucide-react';
import Link from 'next/link';
import type { MarketplaceHelper } from '../types';

interface HelperCardProps {
    helper: MarketplaceHelper;
}

export function HelperCard({ helper }: HelperCardProps) {
    return (
        <Card className="flex h-full flex-col overflow-hidden transition-all hover:shadow-md">
            <CardHeader className="pb-4">
                <div className="flex items-start justify-between">
                    <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-primary/10 text-primary">
                        <Zap className="h-6 w-6" />
                    </div>
                    <Badge variant="secondary" className="font-mono text-xs">
                        v{helper.version}
                    </Badge>
                </div>
                <CardTitle className="mt-4 line-clamp-1 text-lg">{helper.name}</CardTitle>
                <div className="flex items-center gap-2 text-xs text-muted-foreground">
                    <Layers className="h-3 w-3" />
                    <span>{helper.manifest.surfaces.join(', ')}</span>
                </div>
            </CardHeader>
            <CardContent className="flex flex-1 flex-col gap-4">
                <p className="line-clamp-2 flex-1 text-sm text-muted-foreground">
                    {helper.description}
                </p>

                <div className="flex gap-2 pt-2">
                    {helper.categories.slice(0, 2).map((cat) => (
                        <Badge key={cat} variant="outline" className="text-xs font-normal">
                            {cat}
                        </Badge>
                    ))}
                    {helper.categories.length > 2 && (
                        <Badge variant="outline" className="text-xs font-normal">
                            +{helper.categories.length - 2}
                        </Badge>
                    )}
                </div>

                <Button asChild className="mt-2 w-full">
                    <Link href={`/marketplace/${helper.id}`}>View Details</Link>
                </Button>
            </CardContent>
        </Card>
    );
}
