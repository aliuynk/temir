import { notFound } from 'next/navigation';
import HelperRunner from '../../../../components/console/helper-runner';
import { getConsoleHelper } from '../../../../data/mock-helpers';

interface RunnerPageProps {
  params: { helperId: string };
}

export default function HelperRunnerPage({ params }: RunnerPageProps) {
  const helper = getConsoleHelper(params.helperId);
  if (!helper) {
    notFound();
  }

  return (
    <div className="space-y-8">
      <div className="space-y-2">
        <p className="text-xs uppercase tracking-widest text-slate-400">Console Runner</p>
        <div className="flex flex-col gap-2 md:flex-row md:items-center md:justify-between">
          <div>
            <h2 className="text-3xl font-semibold text-slate-900">{helper.name}</h2>
            <p className="text-sm text-slate-500">{helper.description}</p>
          </div>
          <div className="flex flex-wrap gap-2 text-xs text-slate-500">
            <span className="rounded-full border border-slate-200 px-3 py-1 font-semibold uppercase tracking-widest text-slate-500">
              {helper.source}
            </span>
            <span className="rounded-full border border-slate-200 px-3 py-1 font-semibold text-slate-500">
              v{helper.version}
            </span>
          </div>
        </div>
      </div>
      <HelperRunner helper={helper} />
    </div>
  );
}


