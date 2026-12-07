import { Check, Clapperboard, Copy, Image as ImageIcon, MessageSquareText } from 'lucide-react';
import { useState, type ReactNode } from 'react';

import type { Catalog, CatalogModel, MediaCatalogModel, TextCatalogModel } from '../lib/types';
import type { Snippet } from './code';
import { Badge, Card, CardHeader, cx } from './ui';

/** A price in dollars, exact to the micro-dollar, with at least two decimals. */
export function price(usd: number): string {
  const [whole, frac = ''] = usd.toFixed(6).replace(/0+$/, '').split('.');
  return `$${Number(whole).toLocaleString('en-US')}.${frac.padEnd(2, '0')}`;
}

export function context(tokens: number | null): string {
  if (!tokens) return '—';
  return tokens >= 1_000_000 ? `${tokens / 1_000_000}M` : `${Math.round(tokens / 1000)}K`;
}

export const KIND_META: Record<CatalogModel['kind'], { label: string; icon: typeof ImageIcon }> = {
  text: { label: 'Text', icon: MessageSquareText },
  image: { label: 'Image', icon: ImageIcon },
  video: { label: 'Video', icon: Clapperboard },
};

function ModelName({ model }: { model: CatalogModel }) {
  return (
    <div className="min-w-0">
      <div className="flex items-center gap-2">
        <span className="font-medium text-ink">{model.name}</span>
        {!model.available && <Badge className="!h-5 !px-1.5 !text-[11px]">Soon</Badge>}
      </div>
      <CopyId id={model.id} />
    </div>
  );
}

/** A model id that copies itself when clicked. */
export function CopyId({ id }: { id: string }) {
  const [copied, setCopied] = useState(false);
  const Icon = copied ? Check : Copy;
  return (
    <button
      type="button"
      title="Copy model id"
      onClick={() =>
        void navigator.clipboard.writeText(id).then(() => {
          setCopied(true);
          setTimeout(() => setCopied(false), 1400);
        })
      }
      className="group mt-0.5 inline-flex max-w-full items-center gap-1.5 text-left font-mono text-xs text-ink-3 hover:text-ink"
    >
      <span className="truncate">{id}</span>
      <Icon
        className={cx(
          'size-3 shrink-0 transition-opacity',
          copied ? 'text-good-ink' : 'opacity-0 group-hover:opacity-100',
        )}
      />
    </button>
  );
}

const th = 'px-5 py-2.5 text-left text-xs font-medium text-ink-3 whitespace-nowrap';
const td = 'px-5 py-3 align-top';

function TextTable({ models }: { models: TextCatalogModel[] }) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[680px] text-[13px]">
        <thead className="border-y border-line bg-surface-2/60">
          <tr>
            <th className={th}>Model</th>
            <th className={cx(th, 'text-right')}>Context</th>
            <th className={cx(th, 'text-right')}>Input / 1M tokens</th>
            <th className={cx(th, 'text-right')}>Cached input / 1M</th>
            <th className={cx(th, 'text-right')}>Output / 1M tokens</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-line">
          {models.map((m) => (
            <tr key={m.id}>
              <td className={td}>
                <ModelName model={m} />
                <p className="mt-1 max-w-[360px] text-xs text-ink-3">{m.summary}</p>
              </td>
              <td className={cx(td, 'num text-right text-ink-2')}>{context(m.context)}</td>
              <td className={cx(td, 'num text-right font-medium')}>
                {price(m.pricing.input_per_million_usd)}
              </td>
              <td className={cx(td, 'num text-right text-ink-2')}>
                {m.pricing.cached_input_per_million_usd < m.pricing.input_per_million_usd ? (
                  price(m.pricing.cached_input_per_million_usd)
                ) : (
                  <span title="No discount for cached input">—</span>
                )}
              </td>
              <td className={cx(td, 'num text-right font-medium')}>
                {price(m.pricing.output_per_million_usd)}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function MediaTable({ models }: { models: MediaCatalogModel[] }) {
  const unit = models[0]?.pricing.unit === 'second' ? 'second' : 'image';
  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[680px] text-[13px]">
        <thead className="border-y border-line bg-surface-2/60">
          <tr>
            <th className={th}>Model</th>
            <th className={cx(th, 'text-right')}>Price per {unit}</th>
            <th className={th}>Main options</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-line">
          {models.map((m) => (
            <tr key={m.id}>
              <td className={td}>
                <ModelName model={m} />
                <p className="mt-1 max-w-[320px] text-xs text-ink-3">{m.summary}</p>
              </td>
              <td className={cx(td, 'text-right')}>
                <div className="space-y-0.5">
                  {m.pricing.variants.map((v) => (
                    <div key={v.variant} className="whitespace-nowrap">
                      <span className="num font-medium">{price(v.usd)}</span>
                      {m.pricing.variants.length > 1 || v.variant ? (
                        <span className="ml-1.5 text-xs text-ink-3">{v.variant}</span>
                      ) : null}
                    </div>
                  ))}
                </div>
              </td>
              <td className={td}>
                <div className="flex max-w-[360px] flex-wrap gap-1.5">
                  {m.params
                    .filter((p) => p.name !== 'prompt')
                    .slice(0, 4)
                    .map((p) => (
                      <span
                        key={p.name}
                        title={`${p.values} · default ${p.default}`}
                        className="rounded-md border border-line bg-surface-2 px-1.5 py-0.5 font-mono text-[11.5px] text-ink-2"
                      >
                        {p.name}
                      </span>
                    ))}
                </div>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/** The whole catalogue, one card per kind of model. */
export function CatalogCards({ catalog, footer }: { catalog: Catalog; footer?: ReactNode }) {
  const text = catalog.models.filter((m): m is TextCatalogModel => m.kind === 'text');
  const image = catalog.models.filter((m): m is MediaCatalogModel => m.kind === 'image');
  const video = catalog.models.filter((m): m is MediaCatalogModel => m.kind === 'video');
  const sections: { kind: CatalogModel['kind']; subtitle: string; body: ReactNode; n: number }[] = [
    {
      kind: 'text',
      n: text.length,
      subtitle: 'OpenAI-compatible chat completions, streaming included. Billed per token.',
      body: <TextTable models={text} />,
    },
    {
      kind: 'image',
      n: image.length,
      subtitle: 'Answer in the same request. Billed per image that comes back.',
      body: <MediaTable models={image} />,
    },
    {
      kind: 'video',
      n: video.length,
      subtitle: 'Run in the background; poll or get a webhook. Billed per second of video.',
      body: <MediaTable models={video} />,
    },
  ];
  return (
    <div className="space-y-4">
      {sections
        .filter((s) => s.n > 0)
        .map(({ kind, subtitle, body, n }) => {
          const Icon = KIND_META[kind].icon;
          return (
            <Card key={kind} className="overflow-hidden">
              <CardHeader
                title={
                  <span className="inline-flex items-center gap-2">
                    <Icon className="size-4 text-accent" />
                    {KIND_META[kind].label} models
                    <span className="num text-[13px] font-normal text-ink-3">{n}</span>
                  </span>
                }
                subtitle={subtitle}
              />
              {body}
            </Card>
          );
        })}
      {footer}
    </div>
  );
}

/** Copy-paste examples for the models Temir sells. */
export function modelSnippets(baseUrl: string, key = '$TEMIR_KEY'): Snippet[] {
  const keyJs = key.startsWith('$') ? 'process.env.TEMIR_KEY' : `'${key}'`;
  const keyPy = key.startsWith('$') ? 'os.environ["TEMIR_KEY"]' : `"${key}"`;
  return [
    {
      label: 'curl',
      code: `curl ${baseUrl}/chat/completions \\
  -H "Authorization: Bearer ${key}" \\
  -H "Content-Type: application/json" \\
  -d '{
    "model": "anthropic/claude-sonnet-5.5",
    "messages": [{ "role": "user", "content": "Write a haiku about receipts." }]
  }'`,
    },
    {
      label: 'TypeScript',
      code: `import OpenAI from 'openai';

const client = new OpenAI({
  baseURL: '${baseUrl}',
  apiKey: ${keyJs},
});

const completion = await client.chat.completions.create({
  model: 'openai/gpt-6.2-sol',
  messages: [{ role: 'user', content: 'Summarise this ticket in one line.' }],
});`,
    },
    {
      label: 'Python',
      code: `import os
from openai import OpenAI

client = OpenAI(base_url="${baseUrl}", api_key=${keyPy})

completion = client.chat.completions.create(
    model="google/gemini-3.8-flash",
    messages=[{"role": "user", "content": "Classify: refund or question?"}],
)`,
    },
    {
      label: 'Image',
      code: `curl ${baseUrl}/generations \\
  -H "Authorization: Bearer ${key}" \\
  -H "Content-Type: application/json" \\
  -d '{
    "model": "black-forest-labs/flux-schnell",
    "input": { "prompt": "a lighthouse at dawn, film photo", "num_images": 2 }
  }'
# 200 OK: { "status": "succeeded", "output": { "images": [...] }, "usd": 0.0072, ... }`,
    },
    {
      label: 'Video',
      code: `curl ${baseUrl}/generations \\
  -H "Authorization: Bearer ${key}" \\
  -H "Content-Type: application/json" \\
  -d '{
    "model": "kling/kling-3-pro",
    "input": { "prompt": "waves on a rocky shore at dusk", "duration": 5 },
    "webhook_url": "https://your.app/hooks/temir"
  }'
# 202 Accepted: { "id": "rcpt_…", "status": "processing", "usd": 1.008 }
# Poll until it is done, or wait for the webhook:
curl ${baseUrl}/generations/rcpt_… -H "Authorization: Bearer ${key}"`,
    },
  ];
}
