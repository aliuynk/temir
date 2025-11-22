import { Badge } from '@ac/ui';
import { notFound } from 'next/navigation';
import HelperRunner from '../../../../features/console/components/runner/helper-runner';
import { getConsoleHelper } from '../../../../features/console/data/helpers';

export default async function HelperRunnerPage({
  params,
}: {
  params: Promise<{ helperId: string }>;
}) {
  const { helperId } = await params;
  const helper = await getConsoleHelper(helperId);
  if (!helper) {
    notFound();
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 border-b pb-6 md:flex-row md:items-center md:justify-between">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <h2 className="text-2xl font-bold tracking-tight">{helper.name}</h2>
            <Badge variant="outline">v{helper.version}</Badge>
          </div>
          <p className="text-muted-foreground">{helper.description}</p>
        </div>
        <div className="flex items-center gap-2">
          <Badge variant="secondary" className="uppercase">
            {helper.source}
          </Badge>
        </div>
      </div>
      <HelperRunner helper={helper} />
    </div>
  );
}
