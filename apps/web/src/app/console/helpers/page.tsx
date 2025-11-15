import Link from 'next/link';
import { Button } from '@ac/ui';
import { getConsoleHelpers } from '../../../data/mock-helpers';

export default function ConsoleHelpersPage() {
  const helpers = getConsoleHelpers();

  return (
    <div className="space-y-8">
      <div className="flex flex-col gap-3">
        <div className="flex items-center justify-between">
          <div>
            <p className="text-xs uppercase tracking-widest text-slate-400">Helpers</p>
            <h2 className="text-2xl font-semibold text-slate-900">Console Runner</h2>
            <p className="text-sm text-slate-500">
              Run helpers directly, inspect outputs, and review receipts before publishing to other
              surfaces.
            </p>
          </div>
          <Button className="hidden md:flex">Create helper (coming soon)</Button>
        </div>
      </div>
      <div className="grid gap-6 lg:grid-cols-2">
        {helpers.map((helper) => (
          <article
            key={helper.helperId}
            className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm transition hover:shadow-md"
          >
            <div className="flex items-center justify-between gap-4">
              <div>
                <h3 className="text-xl font-semibold text-slate-900">{helper.name}</h3>
                <p className="text-sm text-slate-500">{helper.description}</p>
              </div>
              <span className="rounded-full border border-slate-200 px-3 py-1 text-xs font-semibold uppercase tracking-widest text-slate-500">
                {helper.source}
              </span>
            </div>
            <dl className="mt-4 grid grid-cols-2 gap-4 text-sm text-slate-500">
              <div>
                <dt className="text-xs uppercase tracking-widest text-slate-400">Version</dt>
                <dd className="font-medium text-slate-900">{helper.version}</dd>
              </div>
              <div>
                <dt className="text-xs uppercase tracking-widest text-slate-400">Surfaces</dt>
                <dd className="font-medium text-slate-900">{helper.surfaces.join(', ')}</dd>
              </div>
            </dl>
            <div className="mt-6 flex items-center justify-between">
              <div className="text-xs text-slate-400">
                Updated{' '}
                <span className="font-medium text-slate-600">
                  {new Date(helper.updatedAt).toLocaleDateString()}
                </span>
              </div>
              <Button asChild>
                <Link href={`/console/helpers/${helper.helperId}`}>Open in runner</Link>
              </Button>
            </div>
          </article>
        ))}
      </div>
    </div>
  );
}
