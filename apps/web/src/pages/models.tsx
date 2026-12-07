import { ArrowRight, KeyRound, ReceiptText, ShieldCheck } from 'lucide-react';

import { CatalogCards, modelSnippets } from '../components/catalog';
import { CodeTabs } from '../components/code';
import { PublicPage } from '../components/public-nav';
import { Button, Callout, Spinner } from '../components/ui';
import { fetchCatalog } from '../lib/api';
import { navigate } from '../lib/router';
import { useAsync } from '../lib/source';

const POINTS = [
  {
    icon: KeyRound,
    title: 'One key, one bill',
    text: 'Anthropic, OpenAI, Google, FLUX, Seedream, Kling, Wan and MiniMax through one OpenAI-compatible API. Top up once, use any of them.',
  },
  {
    icon: ShieldCheck,
    title: 'Budgets that hold',
    text: 'Each agent keeps its daily and monthly limit and its own model list. A call that would break either is refused before it costs anything.',
  },
  {
    icon: ReceiptText,
    title: 'A receipt for every call',
    text: 'Tokens, images or seconds, the price and the budget left, signed and chained. Anyone can check them with the open-source verifier.',
  },
];

const FAQ = [
  {
    q: 'How are prices set?',
    a: 'Each model costs what its provider lists, plus 20%. There is no monthly fee, and top-ups start at $10. Text is billed per token, images per image that comes back, video per second.',
  },
  {
    q: 'What happens when the credit runs out?',
    a: 'Calls to Temir models are refused with HTTP 402 and a signed receipt that says why. Nothing is charged. Calls through your own provider keys keep working.',
  },
  {
    q: 'Do failed generations cost anything?',
    a: 'No. If a provider refuses a prompt or a video job fails, the receipt shows a cost of zero and the credit held for it is released.',
  },
  {
    q: 'Can I keep using my own provider keys?',
    a: 'Yes. Temir models sit next to the providers you add yourself. Both share the same agents, budgets and receipts.',
  },
];

export function PublicModelsPage() {
  const catalog = useAsync(() => fetchCatalog(), []);
  const data = catalog.data;
  const margin = data ? data.markup_bps / 100 : 20;

  return (
    <PublicPage wide>
      <section className="pt-8 pb-12">
        <div className="mb-3 text-[13px] font-semibold tracking-[0.02em] text-accent-ink">
          Models
        </div>
        <h1 className="display max-w-[900px] text-[44px] text-balance sm:text-[60px]">
          {data?.models.length ?? 15} frontier models. One key.
          <br />
          <span className="serif text-[1.06em] text-ink-3">A receipt for every call.</span>
        </h1>
        <p className="mt-5 max-w-[640px] text-[17px] leading-relaxed text-ink-2 text-pretty">
          Text, image and video models behind one OpenAI-compatible API. Pay as you go from prepaid
          credit at the provider&apos;s list price plus {margin}%, with every agent on its own
          budget.
        </p>
        <div className="mt-8 flex flex-wrap gap-3">
          <Button size="lg" variant="primary" onClick={() => navigate('/start')}>
            Start free <ArrowRight className="size-4" />
          </Button>
          <Button size="lg" onClick={() => navigate('/demo/models')}>
            See it in the demo
          </Button>
        </div>
      </section>

      <section className="grid grid-cols-1 gap-4 md:grid-cols-3">
        {POINTS.map(({ icon: Icon, title, text }) => (
          <div key={title} className="rounded-2xl border border-line bg-surface p-6">
            <span className="grid size-9 place-items-center rounded-xl bg-accent-wash text-accent-ink">
              <Icon className="size-4.5" />
            </span>
            <h2 className="mt-4 text-[16px] font-semibold tracking-[-0.01em]">{title}</h2>
            <p className="mt-2 text-[14px] leading-relaxed text-ink-2">{text}</p>
          </div>
        ))}
      </section>

      <section className="mt-14 grid grid-cols-1 gap-10 lg:grid-cols-[340px_minmax(0,1fr)] lg:items-start">
        <div>
          <h2 className="text-[28px] leading-[1.1] font-semibold tracking-[-0.03em]">
            Change the base URL. Keep your code.
          </h2>
          <p className="mt-3 text-[15px] leading-relaxed text-ink-2">
            Any OpenAI SDK works for text. Images and video use one more endpoint,{' '}
            <span className="font-mono text-[13px]">/v1/generations</span>. The key is the agent key
            Temir gives you.
          </p>
        </div>
        <CodeTabs snippets={modelSnippets(data?.base_url ?? 'https://temir.ai/v1')} />
      </section>

      <section className="mt-16">
        <h2 className="mb-5 text-[28px] leading-[1.1] font-semibold tracking-[-0.03em]">Prices</h2>
        {data ? (
          <CatalogCards
            catalog={data}
            footer={
              <p className="px-1 text-[13px] text-ink-3">
                Prices in US dollars, checked against provider list prices on {data.checked_at}.
                They include Temir&apos;s {margin}% and nothing else. Models marked Soon are listed
                at their final price and are not switched on yet.
              </p>
            }
          />
        ) : catalog.error ? (
          <Callout tone="bad" title="Could not load prices">
            {catalog.error.message}
          </Callout>
        ) : (
          <div className="grid h-40 place-items-center">
            <Spinner />
          </div>
        )}
      </section>

      <section className="mt-16 grid grid-cols-1 gap-10 lg:grid-cols-[340px_minmax(0,1fr)]">
        <h2 className="text-[28px] leading-[1.1] font-semibold tracking-[-0.03em]">
          The short answers.
        </h2>
        <div className="divide-y divide-line border-y border-line">
          {FAQ.map(({ q, a }) => (
            <div key={q} className="py-5">
              <h3 className="text-[16px] font-medium">{q}</h3>
              <p className="mt-2 max-w-[680px] text-[14.5px] leading-relaxed text-ink-2">{a}</p>
            </div>
          ))}
        </div>
      </section>
    </PublicPage>
  );
}
