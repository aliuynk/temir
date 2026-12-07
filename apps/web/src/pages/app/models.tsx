import { AlertTriangle, KeyRound, ReceiptText, Wallet } from 'lucide-react';

import { CatalogCards, modelSnippets } from '../../components/catalog';
import { CodeTabs } from '../../components/code';
import { Button, Callout, Card, CardHeader, Spinner } from '../../components/ui';
import { usd } from '../../lib/format';
import { Link, navigate } from '../../lib/router';
import { useAsync, useSource } from '../../lib/source';
import { PageHeader, useBase } from './shell';

export function ModelsPage() {
  const base = useBase();
  const source = useSource();
  const catalog = useAsync(() => source.catalog(), [source]);
  const overview = useAsync(() => source.overview(), [source]);
  const data = catalog.data;
  const margin = data ? data.markup_bps / 100 : 20;
  const anyOff = data?.models.some((m) => !m.available);
  const balance = overview.data?.credit.balance_usd_micros;

  return (
    <>
      <PageHeader
        title="Models"
        subtitle={`${data?.models.length ?? 15} text, image and video models behind one Temir key. Paid from credit at the provider's list price plus ${margin}%.`}
        actions={
          <Button
            variant="primary"
            icon={<Wallet className="size-4" />}
            onClick={() => navigate(`${base}/billing`)}
          >
            Add credit
          </Button>
        }
      />

      {!data ? (
        <div className="grid h-60 place-items-center">
          {catalog.error ? (
            <Callout tone="bad" title="Could not load the catalogue">
              {catalog.error.message}
            </Callout>
          ) : (
            <Spinner />
          )}
        </div>
      ) : (
        <div className="space-y-4">
          {anyOff && (
            <Callout
              tone="warn"
              icon={<AlertTriangle className="size-4" />}
              title="Models marked Soon are not switched on yet"
            >
              Their prices are final. Calls to them answer 503 until they are on, and nothing is
              charged. Your own provider keys under Providers work as before.
            </Callout>
          )}

          <div className="grid grid-cols-1 gap-4 xl:grid-cols-[minmax(0,1fr)_360px]">
            <Card className="overflow-hidden">
              <CardHeader
                title="Quickstart"
                subtitle={
                  <>
                    Any OpenAI SDK works. Use an agent key (<span className="font-mono">tmr_…</span>
                    ) as the API key.
                  </>
                }
              />
              <div className="px-5 pb-5">
                <CodeTabs snippets={modelSnippets(data.base_url)} />
              </div>
            </Card>

            <Card className="flex flex-col">
              <CardHeader title="How billing works" />
              <ul className="space-y-4 px-5 pb-5 text-[13px] text-ink-2">
                <li className="flex gap-3">
                  <Wallet className="mt-0.5 size-4 shrink-0 text-accent" />
                  <span>
                    Calls are paid from your workspace credit.{' '}
                    {balance !== undefined && (
                      <>
                        You have <span className="font-medium text-ink">{usd(balance)}</span>.{' '}
                      </>
                    )}
                    <Link href={`${base}/billing`} className="text-accent-ink hover:underline">
                      Add credit
                    </Link>
                  </span>
                </li>
                <li className="flex gap-3">
                  <KeyRound className="mt-0.5 size-4 shrink-0 text-accent" />
                  <span>
                    The agent&apos;s budget, its provider list and its model list apply to every
                    call. Limit models under{' '}
                    <Link href={`${base}/agents`} className="text-accent-ink hover:underline">
                      Agents
                    </Link>
                    .
                  </span>
                </li>
                <li className="flex gap-3">
                  <ReceiptText className="mt-0.5 size-4 shrink-0 text-accent" />
                  <span>
                    Each call gets a signed receipt with the tokens, images or seconds it used and
                    what it cost. Failed generations cost nothing.
                  </span>
                </li>
              </ul>
              <p className="mt-auto border-t border-line px-5 py-3 text-xs text-ink-3">
                Prices checked against provider list prices on {data.checked_at}. They include
                Temir&apos;s {margin}% and nothing else.
              </p>
            </Card>
          </div>

          <CatalogCards catalog={data} />
        </div>
      )}
    </>
  );
}
