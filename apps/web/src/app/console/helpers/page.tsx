import {
  Badge,
  Button,
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from '@ac/ui';
import { ArrowRight } from 'lucide-react';
import Link from 'next/link';
import { getConsoleHelpers } from '../../../features/console/data/helpers';

export default async function ConsoleHelpersPage() {
  const helpers = await getConsoleHelpers();

  return (
    <div className="space-y-8">
      <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
        <div>
          <h2 className="text-2xl font-bold tracking-tight">Console Runner</h2>
          <p className="text-muted-foreground">
            Run helpers directly, inspect outputs, and review receipts.
          </p>
        </div>
        <Button disabled>Create helper (soon)</Button>
      </div>
      <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
        {helpers.map((helper) => (
          <Card key={helper.helperId} className="flex flex-col">
            <CardHeader>
              <div className="flex items-start justify-between gap-4">
                <div className="space-y-1">
                  <CardTitle className="text-xl">{helper.name}</CardTitle>
                  <CardDescription className="line-clamp-2">
                    {helper.description}
                  </CardDescription>
                </div>
                <Badge variant="outline" className="uppercase">
                  {helper.source}
                </Badge>
              </div>
            </CardHeader>
            <CardContent className="flex-1">
              <div className="grid grid-cols-2 gap-4 text-sm">
                <div>
                  <p className="text-xs font-medium text-muted-foreground uppercase tracking-wider">Version</p>
                  <p className="font-medium">{helper.version}</p>
                </div>
                <div>
                  <p className="text-xs font-medium text-muted-foreground uppercase tracking-wider">Surfaces</p>
                  <p className="font-medium">{helper.surfaces.join(', ')}</p>
                </div>
              </div>
            </CardContent>
            <CardFooter className="border-t bg-muted/50 p-4">
              <div className="flex w-full items-center justify-between">
                <span className="text-xs text-muted-foreground">
                  Updated {helper.updatedAt ? new Date(helper.updatedAt).toLocaleDateString() : '-'}
                </span>
                <Button size="sm" variant="secondary" asChild>
                  <Link href={`/console/helpers/${helper.helperId}`} className="gap-2">
                    Open Runner <ArrowRight className="h-3 w-3" />
                  </Link>
                </Button>
              </div>
            </CardFooter>
          </Card>
        ))}
      </div>
    </div>
  );
}
