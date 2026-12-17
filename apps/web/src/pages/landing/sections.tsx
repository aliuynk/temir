import { Check, Lock, Minus, Plus, X } from 'lucide-react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { useState, type ReactNode } from 'react';

import { Divider, Lozenge, Tamga } from '../../components/brand';
import { Carved } from '../../components/carved';
import { CountUp, EASE, Reveal } from '../../components/motion';
import { GITHUB_URL } from '../../components/public-nav';
import { cx } from '../../components/ui';
import { MODEL_SALES } from '../../lib/features';
import { Cta, Heading, Section, SectionHead } from './kit';

/* ------------------------------------------------------------------- problem */

const PROBLEMS = [
  {
    title: 'Runaway loops',
    text: 'An agent retries a failing tool all night. Your provider shows it tomorrow, as one number for the whole organization.',
    proof: 'retry 38,390 · nobody awake',
  },
  {
    title: 'Keys with no limits',
    text: 'Provider keys have organization-wide limits at best. You cannot give the support bot $5 a day and the research agent $50.',
    proof: 'OPENAI_API_KEY · limit: everyone',
  },
  {
    title: 'Logs nobody else trusts',
    text: 'When a customer asks whether your agent issued that refund, your own logs are your word against theirs.',
    proof: 'agent.log · editable by you',
  },
];

export function Problem() {
  return (
    <Section>
      <SectionHead no="02" name="The problem" note="Why a gate" />
      <Heading
        className="mt-14 sm:mt-20"
        plain="Agents spend real money now."
        felt="Nobody can prove what they did."
      >
        Your agents are many, they run unattended, and they call tools that move money. The provider
        dashboard is a day late and sees one organization, not one agent.
      </Heading>
      <div className="mt-16 grid grid-cols-1 border-t-[1.5px] border-ink md:grid-cols-3">
        {PROBLEMS.map((item, i) => (
          <Reveal
            key={item.title}
            delay={i * 0.08}
            className={cx(
              'border-b border-line-strong py-9 md:border-b-0 md:px-8',
              i > 0 && 'md:border-l',
              i === 0 && 'md:pl-0',
            )}
          >
            <div className="bengu text-[64px] leading-none font-light text-ink-3">0{i + 1}</div>
            <h3 className="mt-8 text-[19px]">{item.title}</h3>
            <p className="mt-3 text-[16px] leading-[1.65] text-ink-2">{item.text}</p>
            <p className="mt-6 border-l-[3px] border-accent pl-3 font-mono text-[11.5px] text-ink-3">
              {item.proof}
            </p>
          </Reveal>
        ))}
      </div>
    </Section>
  );
}

/* --------------------------------------------------------------- how it works */

const STEPS = [
  {
    title: 'Add your providers',
    text: 'OpenAI, Anthropic, any MCP server, any paid HTTP API. Their keys are encrypted and never leave Temir.',
  },
  {
    title: 'Give each agent a budget',
    text: 'A daily limit, a cap per call, the providers it may use and the tools it may call. It gets its own Temir key.',
  },
  {
    title: 'Point the agent at Temir',
    text: 'Swap the base URL and the key. Every call is now checked, metered, failed over if needed, and signed.',
  },
];

function Panel({
  title,
  children,
  className,
}: {
  title: string;
  children: ReactNode;
  className?: string;
}) {
  return (
    <div className={cx('border-[1.5px] border-ink bg-page', className)}>
      <div className="eyebrow flex items-center gap-2.5 border-b-[1.5px] border-ink px-5 py-3 !text-[11px] text-ink">
        <Lozenge className="!h-[6px] !w-[6px] text-accent" />
        {title}
      </div>
      {children}
    </div>
  );
}

function ProvidersPanel() {
  const rows = [
    { name: 'openai', label: 'OpenAI', kind: 'LLM', note: 'fails over to openrouter' },
    { name: 'anthropic', label: 'Anthropic', kind: 'LLM', note: '' },
    { name: 'github', label: 'GitHub MCP', kind: 'MCP', note: '42 tools' },
    { name: 'search', label: 'Brave Search API', kind: 'HTTP', note: '$0.005 per call' },
  ];
  return (
    <Panel title="Providers">
      <ul className="divide-y divide-line-strong">
        {rows.map((row) => (
          <li key={row.name} className="flex items-center gap-4 px-5 py-3.5">
            <span className="bengu w-11 shrink-0 text-[11px] tracking-[0.14em] text-ink-3">
              {row.kind}
            </span>
            <div className="min-w-0 flex-1">
              <div className="font-mono text-[14px] font-medium">{row.name}</div>
              <div className="mt-0.5 truncate text-[13px] text-ink-3">
                {row.label}
                {row.note && ` · ${row.note}`}
              </div>
            </div>
            <span className="hidden items-center gap-1.5 font-mono text-[11.5px] text-ink-3 sm:inline-flex">
              <Lock className="size-3" strokeLinecap="square" /> key encrypted
            </span>
          </li>
        ))}
      </ul>
    </Panel>
  );
}

function AgentPanel() {
  const tools = [
    ['search_web', true],
    ['fetch_page', true],
    ['create_issue', true],
    ['delete_repo', false],
  ] as const;
  return (
    <Panel title="Agents ⁚ research-agent">
      <div className="flex items-center gap-4 border-b border-line-strong px-5 py-4">
        <span className="grid size-11 place-items-center border-[1.5px] border-ink">
          <Tamga of="research-agent" className="size-7" />
        </span>
        <div>
          <div className="font-mono text-[14px] font-medium">research-agent</div>
          <div className="text-[13px] text-ink-3">anthropic, search · 4 tools</div>
        </div>
      </div>
      <div className="grid grid-cols-2 divide-x divide-line-strong border-b border-line-strong">
        {[
          ['Daily limit', '$10.00'],
          ['Cap per call', '$0.05'],
        ].map(([label, value]) => (
          <div key={label} className="px-5 py-4">
            <div className="eyebrow !text-[10.5px] text-ink-3">{label}</div>
            <div className="mt-2 flex items-center justify-between">
              <span className="bengu text-[30px] leading-none">{value}</span>
              <span className="flex gap-1.5 text-ink-3">
                <Minus className="size-4" strokeLinecap="square" />
                <Plus className="size-4" strokeLinecap="square" />
              </span>
            </div>
          </div>
        ))}
      </div>
      <div className="px-5 py-4">
        <div className="eyebrow !text-[10.5px] text-ink-3">Tools it may call</div>
        <div className="mt-3 flex flex-wrap gap-2">
          {tools.map(([tool, allowed]) => (
            <span
              key={tool}
              className={cx(
                'inline-flex items-center gap-1.5 border px-2.5 py-1.5 font-mono text-[12px]',
                allowed
                  ? 'border-line-strong text-ink'
                  : 'border-accent bg-accent text-white line-through decoration-white/70',
              )}
            >
              {allowed ? (
                <Check className="size-3" strokeWidth={3} strokeLinecap="square" />
              ) : (
                <X className="size-3" strokeWidth={3} strokeLinecap="square" />
              )}
              {tool}
            </span>
          ))}
        </div>
      </div>
      <div className="truncate border-t border-line-strong bg-surface-2 px-5 py-3 font-mono text-[12px] text-ink-2">
        tmr_wACME0000001_research_a7f2c91e…
      </div>
    </Panel>
  );
}

function DiffLine({ sign, children }: { sign: '+' | '-' | ' '; children: string }) {
  return (
    <div
      className={cx(
        'flex px-5',
        sign === '+' && 'bg-[#ece7dd]/[0.09] text-[#ece7dd]',
        sign === '-' && 'text-[#ece7dd]/35 line-through decoration-heat-bright/80',
        sign === ' ' && 'text-[#ece7dd]/55',
      )}
    >
      <span
        className={cx('w-5 shrink-0 select-none', sign === '+' ? 'text-heat-bright' : 'opacity-60')}
      >
        {sign}
      </span>
      <span className="whitespace-pre">{children}</span>
    </div>
  );
}

function CodePanel() {
  return (
    <div className="border-[1.5px] border-ink">
      <div className="bg-iron font-mono text-[12.5px] leading-[1.9] sm:text-[13px]">
        <div className="eyebrow flex items-center gap-2.5 border-b border-[#ece7dd]/18 px-5 py-3 !text-[11px] text-[#ece7dd]/70">
          <Lozenge className="!h-[6px] !w-[6px] text-heat-bright" />
          agent.ts
        </div>
        <div className="overflow-x-auto py-4">
          <DiffLine sign=" ">{'const client = new OpenAI({'}</DiffLine>
          <DiffLine sign="-">{"  baseURL: 'https://api.openai.com/v1',"}</DiffLine>
          <DiffLine sign="-">{'  apiKey: process.env.OPENAI_API_KEY,'}</DiffLine>
          <DiffLine sign="+">{"  baseURL: 'https://temir.ai/p/openai',"}</DiffLine>
          <DiffLine sign="+">{'  apiKey: process.env.TEMIR_AGENT_KEY,'}</DiffLine>
          <DiffLine sign=" ">{'});'}</DiffLine>
        </div>
      </div>
      <div className="border-t-[1.5px] border-ink bg-page font-mono text-[12px]">
        <div className="eyebrow border-b border-line-strong px-5 py-3 !text-[10.5px] text-ink-3">
          Response headers
        </div>
        <div className="px-5 py-4 text-ink-2">
          {[
            ['temir-receipt-id', 'rcpt_7Hq2mXc9VbN4tKpR2sLw8e'],
            ['temir-cost-usd', '0.000881'],
            ['temir-budget-remaining-usd', '9.587119'],
          ].map(([k, v]) => (
            <div key={k} className="truncate leading-[1.9]">
              <span className="text-ink">{k}:</span> {v}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

const PANELS = [ProvidersPanel, AgentPanel, CodePanel];

/** Where Temir stands: where the word divider stands, between two words. */
function Between() {
  const rule = 'hidden h-[1.5px] flex-1 bg-ink md:block';
  return (
    <Reveal>
      <div className="mt-14 flex flex-col items-start gap-5 md:flex-row md:items-center md:gap-6">
        <span className="bengu text-[15px] tracking-[0.14em] uppercase md:text-[17px]">
          Your agent
        </span>
        <span className={rule} />
        <span className="flex items-center gap-4 text-accent">
          <Divider className="text-[38px]" />
          <span className="bengu text-[22px] font-bold tracking-[0.08em] text-ink uppercase">
            Temir
          </span>
        </span>
        <span className={rule} />
        <span className="bengu flex flex-wrap items-center gap-x-3 gap-y-1 text-[15px] tracking-[0.14em] uppercase md:text-[17px]">
          OpenAI <Divider className="text-[12px] text-ink-3" /> Anthropic
          <Divider className="text-[12px] text-ink-3" /> MCP
          <Divider className="text-[12px] text-ink-3" /> any paid API
        </span>
      </div>
    </Reveal>
  );
}

export function HowItWorks() {
  return (
    <Section id="how" tone="chalk">
      <SectionHead no="03" name="How it works" note="Three steps, one line of code" />
      <Heading className="mt-14 sm:mt-20" plain="Change one line." felt="Keep your code.">
        No SDK, no agent framework to adopt. Temir speaks the OpenAI, Anthropic and MCP protocols
        your agents already use.
      </Heading>
      <Between />
      <div className="mt-14 border-b-[1.5px] border-ink">
        {STEPS.map((step, i) => {
          const Visual = PANELS[i]!;
          return (
            <div
              key={step.title}
              className="grid grid-cols-1 gap-x-10 gap-y-8 border-t-[1.5px] border-ink py-10 lg:grid-cols-[96px_minmax(0,0.8fr)_minmax(0,1fr)] lg:py-14"
            >
              <div className="bengu text-[56px] leading-[0.8] font-light text-ink-3">0{i + 1}</div>
              <Reveal>
                <h3 className="text-[24px] leading-[1.1] sm:text-[30px]">{step.title}</h3>
                <p className="mt-4 max-w-[440px] text-[17px] leading-[1.65] text-ink-2">
                  {step.text}
                </p>
              </Reveal>
              <Reveal delay={0.1}>
                <Visual />
              </Reveal>
            </div>
          );
        })}
      </div>
    </Section>
  );
}

/* ------------------------------------------------------------------- features */

const LEDGER = [
  {
    title: 'Hard budgets',
    text: 'Daily and monthly limits per agent, plus a cap per call. Checked before the request leaves, not on next month’s invoice.',
    spec: ['402', 'budget_exceeded'],
  },
  {
    title: 'Tool allowlists for MCP',
    text: 'Blocked tools disappear from tools/list, so the model never sees them. If it tries anyway, it gets a readable error.',
    spec: ['tools/list', 'minus delete_repo'],
  },
  {
    title: 'Signed, chained receipts',
    text: 'Ed25519 over canonical JSON, each one holding the hash of the last. Edited, dropped or reordered receipts fail verification.',
    spec: ['Ed25519', 'RFC 8785', 'SHA-256'],
  },
  {
    title: 'Failover',
    text: 'A 429 or 5xx from one provider retries on the next one you chose, with model names mapped. Still one call, one receipt.',
    spec: ['429 or 5xx', 'next provider'],
  },
  {
    title: 'A live dashboard',
    text: 'Spend by agent by hour, budgets about to run out, every receipt as it is signed, and a switch to pause any agent.',
    spec: ['spend', 'budgets', 'pause'],
  },
  {
    title: 'Runs on your own Cloudflare account',
    text: 'One Worker and one Durable Object per workspace. The free plan is enough to start.',
    spec: ['1 Worker', 'SQLite per workspace'],
  },
];

/** What you get, set as a ledger: one ruled line per capability, no tiles. */
export function Ledger() {
  return (
    <Section>
      <SectionHead no="05" name="What you get" note="Six lines, all of it in every plan" />
      <Heading
        className="mt-14 sm:mt-20"
        plain="A spending policy your agents"
        felt="can’t talk their way around."
      />
      <ul className="mt-16 border-b-[1.5px] border-ink">
        {LEDGER.map((row, i) => (
          <Reveal
            as="li"
            key={row.title}
            delay={i * 0.04}
            className="group grid grid-cols-[44px_minmax(0,1fr)] gap-x-6 gap-y-3 border-t-[1.5px] border-ink py-7 transition-colors duration-200 hover:bg-surface lg:grid-cols-[72px_minmax(0,0.9fr)_minmax(0,1.1fr)_minmax(0,0.7fr)] lg:items-baseline lg:py-8"
          >
            <span className="bengu num flex items-center gap-2 text-[15px] text-ink-3">
              <Lozenge className="!h-[7px] !w-[7px] text-accent opacity-0 transition-opacity duration-200 group-hover:opacity-100" />
              0{i + 1}
            </span>
            <h3 className="text-[20px] leading-[1.15] sm:text-[24px]">{row.title}</h3>
            <p className="col-start-2 text-[16px] leading-[1.6] text-ink-2 lg:col-start-3">
              {row.text}
            </p>
            <p className="col-start-2 flex flex-wrap items-center gap-x-2.5 gap-y-1 font-mono text-[12px] text-ink-3 lg:col-start-4 lg:justify-end">
              {row.spec.map((part, n) => (
                <span key={part} className="flex items-center gap-2.5">
                  {n > 0 && <Divider className="text-[10px]" />}
                  {part}
                </span>
              ))}
            </p>
          </Reveal>
        ))}
      </ul>
    </Section>
  );
}

/* --------------------------------------------------------------------- origin */

const LETTERS: [string, string][] = [
  ['𐱅', 'T'],
  ['𐰢', 'M'],
  ['𐰼', 'R'],
  ['⁚', ''],
  ['𐰴', 'K'],
  ['𐰯', 'P'],
  ['𐰍', 'Ğ'],
];

/**
 * Where the name and the whole identity come from. This is the section no other company
 * could put on its site.
 */
export function Origin() {
  return (
    <Section tone="chalk" className="grain">
      <div className="relative z-10">
        <SectionHead no="06" name="The name" note="Orkhon valley, year 732" />
        <div className="mt-14 grid grid-cols-1 gap-x-16 gap-y-14 sm:mt-20 lg:grid-cols-[minmax(0,1.1fr)_minmax(0,0.9fr)]">
          <div>
            <Reveal>
              <div
                className="flex flex-row-reverse items-end justify-end gap-[2.2vw] lg:gap-6"
                role="img"
                aria-label="Temir Kapıg, the Iron Gate, in Old Turkic script"
              >
                {LETTERS.map(([glyph, latin], i) => (
                  <span key={i} className="flex flex-col items-center gap-4">
                    <span
                      className={cx(
                        'bengu block text-[15vw] leading-[0.9] sm:text-[12vw] lg:text-[112px]',
                        latin ? 'text-ink' : 'text-accent',
                      )}
                      lang="otk"
                    >
                      {glyph}
                    </span>
                    <span className="eyebrow h-4 text-ink-3">{latin}</span>
                  </span>
                ))}
              </div>
            </Reveal>
            <p className="eyebrow mt-7 flex flex-wrap items-center gap-3 text-ink-2">
              Temir kapıg <Divider className="text-[11px] text-accent" /> the Iron Gate
              <Divider className="text-[11px] text-accent" /> read right to left
            </p>
            <dl className="mt-12 border-b border-line-strong">
              {[
                {
                  mark: <Lozenge className="!h-[18px] !w-[18px] text-accent" />,
                  name: 'The stop',
                  text: 'The full stop of every sentence here, and the one thing in colour. It marks where spend ends.',
                },
                {
                  mark: <Divider className="text-[26px] text-ink" />,
                  name: 'The divider',
                  text: 'How the steles part two words. Temir stands in that place: between your agent and what it calls.',
                },
                {
                  mark: <Tamga of="temir-kapig" className="size-9 text-ink" />,
                  name: 'The tamga',
                  text: 'A mark drawn from a hash. The same receipt always draws the same one; change a byte and it changes.',
                },
              ].map((row) => (
                <div
                  key={row.name}
                  className="grid grid-cols-[56px_minmax(0,1fr)] items-center gap-x-5 border-t border-line-strong py-5 sm:grid-cols-[56px_150px_minmax(0,1fr)]"
                >
                  <span className="grid h-10 place-items-center justify-self-start">
                    {row.mark}
                  </span>
                  <dt className="eyebrow text-ink">{row.name}</dt>
                  <dd className="col-start-2 mt-1 text-[14.5px] leading-[1.55] text-ink-2 sm:col-start-3 sm:mt-0">
                    {row.text}
                  </dd>
                </div>
              ))}
            </dl>
          </div>
          <div>
            <h2 className="display text-[34px] sm:text-[44px] lg:text-[52px]">
              Temir means iron.
              <span className="block font-light text-ink-3">It was first cut in stone.</span>
            </h2>
            <div className="mt-7 space-y-5 text-[17px] leading-[1.7] text-ink-2">
              <p>
                Temir is the Old Turkic word for iron. In 732 it was chiselled into the Kül Tigin
                stele in the Orkhon valley, in today’s Mongolia, inside a place name: Temir Kapıg,
                the Iron Gate, the mountain pass the inscription gives as the western limit of the
                khaganate’s reach.
              </p>
              <p>
                A limit that holds, and a record cut where anyone can read it. Thirteen centuries
                later that is still the whole job, so everything you see here is made from that
                inscription: letters built from chisel strokes, the lozenge a chisel point leaves,
                and a tamga, the mark a clan put on what was theirs, for every agent and every
                receipt.
              </p>
            </div>
            <p className="mt-7 flex flex-wrap gap-x-5 gap-y-2 font-mono text-[12px] text-ink-3">
              <a
                className="underline decoration-line-strong underline-offset-4 hover:text-ink hover:decoration-accent"
                href="https://en.wikipedia.org/wiki/Iron_Gate_(Central_Asia)"
                target="_blank"
                rel="noreferrer"
              >
                Iron Gate (Central Asia)
              </a>
              <a
                className="underline decoration-line-strong underline-offset-4 hover:text-ink hover:decoration-accent"
                href="https://en.wikipedia.org/wiki/Orkhon_inscriptions"
                target="_blank"
                rel="noreferrer"
              >
                Orkhon inscriptions
              </a>
            </p>
          </div>
        </div>

        <div className="mt-20 border-t-[1.5px] border-ink pt-5">
          <div className="eyebrow flex flex-wrap items-center justify-between gap-3 text-ink-2">
            <span className="flex items-center gap-3">
              Temir Bengü <Divider className="text-[11px] text-accent" /> the typeface, drawn for
              Temir
            </span>
            <span className="text-ink-3">Bengü: eternal, the steles’ word for their own stone</span>
          </div>
          <Reveal>
            <p
              aria-hidden
              className="bengu mt-8 text-[7.4vw] leading-[1.12] font-light tracking-[0.02em] break-all text-ink lg:text-[74px]"
            >
              ABCÇDEFGĞHIİJKLMNOÖPRSŞTUÜVYZ
              <span className="font-bold"> 0123456789</span>
              <span className="text-accent"> .</span>
              <span> ⁚ $ → </span>
            </p>
          </Reveal>
        </div>
      </div>
    </Section>
  );
}

/* --------------------------------------------------------------------- models */

const MODEL_GROUPS = [
  {
    label: 'Text',
    names: [
      'Claude Opus 5.5',
      'Claude Sonnet 5.5',
      'Claude Haiku 5.5',
      'GPT-6.2 Sol',
      'GPT-6 Luna',
      'Gemini 4 Neon',
      'Gemini 3.8 Flash',
      'DeepSeek V4.1 Flash',
    ],
  },
  {
    label: 'Image',
    names: ['FLUX.1 [schnell]', 'FLUX.2 [pro]', 'Nano Banana 2', 'Seedream 5.0 Lite'],
  },
  { label: 'Video', names: ['Kling 3 Pro', 'Wan 3.0', 'MiniMax H3 Max'] },
];

export function Models() {
  return (
    <Section>
      <SectionHead no="06 b" name="Temir models" note="Optional" />
      <div className="mt-14 flex flex-col justify-between gap-10 sm:mt-20 lg:flex-row lg:items-end">
        <Heading plain="One key." felt="Fifteen models.">
          No provider accounts? Use ours. Text, image and video on the same agent key, paid from
          prepaid credit at the provider’s list price plus 20%. Budgets and receipts work exactly
          the same.
        </Heading>
        <Reveal delay={0.2} className="shrink-0">
          <Cta href="/models" tone="iron">
            Models and prices
          </Cta>
        </Reveal>
      </div>
      <div className="mt-14 border-b-[1.5px] border-ink">
        {MODEL_GROUPS.map((group) => (
          <div
            key={group.label}
            className="grid grid-cols-[72px_minmax(0,1fr)] gap-6 border-t-[1.5px] border-ink py-6"
          >
            <span className="eyebrow pt-1 text-ink-3">{group.label}</span>
            <p className="bengu flex flex-wrap items-center gap-x-4 gap-y-2 text-[20px] sm:text-[26px]">
              {group.names.map((name, i) => (
                <span key={name} className="flex items-center gap-4">
                  {i > 0 && <Divider className="text-[13px] text-ink-3" />}
                  {name}
                </span>
              ))}
            </p>
          </div>
        ))}
      </div>
    </Section>
  );
}

/* -------------------------------------------------------------------- pricing */

export function Pricing() {
  const plans = [
    {
      name: 'Self-hosted',
      price: '$0',
      unit: 'forever',
      note: 'MIT license, on your own Cloudflare account',
      items: [
        'Every feature on this page',
        'Your own signing key',
        'Unlimited agents and providers',
        'Community support on GitHub',
      ],
      cta: (
        <Cta
          href={`${GITHUB_URL}#self-host-in-five-minutes`}
          tone="line"
          size="md"
          className="w-full"
        >
          Deploy it yourself
        </Cta>
      ),
    },
    {
      name: 'Cloud',
      price: '$0.50',
      unit: 'per 1,000 receipts',
      note: 'The first 10,000 receipts every month are free. Billed monthly.',
      items: [
        'Hosted and updated for you',
        'Budget alerts to Slack or any webhook',
        '90-day retention, export any time',
        'Public receipt pages',
      ],
      featured: true,
      cta: (
        <Cta href="/start" tone="stone" size="md" className="w-full">
          Start free
        </Cta>
      ),
    },
    {
      name: 'Enterprise',
      price: 'Let’s talk',
      unit: '',
      note: 'For regulated teams and platforms',
      items: [
        'Signing keys in your KMS',
        'Longer retention and legal hold',
        'SSO and audit export',
        'Uptime commitment',
      ],
      cta: (
        <Cta href={`${GITHUB_URL}/discussions`} tone="line" size="md" className="w-full">
          Get in touch
        </Cta>
      ),
    },
  ];
  return (
    <Section id="pricing">
      <SectionHead no="07" name="Pricing" note="No seats, no minimum" />
      <Heading className="mt-14 sm:mt-20" plain="Pay for receipts." felt="Not for seats.">
        Self-host it for free, or let us run it and pay only for the calls your agents make.
      </Heading>
      <div className="mt-16 grid grid-cols-1 border-[1.5px] border-ink lg:grid-cols-3">
        {plans.map((plan, i) => (
          <Reveal
            key={plan.name}
            delay={i * 0.06}
            className={cx(
              'flex flex-col p-7 sm:p-9',
              i > 0 && 'border-t-[1.5px] border-ink lg:border-t-0 lg:border-l-[1.5px]',
              plan.featured ? 'bg-iron text-[#ece7dd]' : 'bg-surface',
            )}
          >
            <div className="flex items-center justify-between">
              <h3 className="text-[15px]">{plan.name}</h3>
              {plan.featured && (
                <span className="eyebrow flex items-center gap-2 !text-[10.5px] text-heat-bright">
                  <Lozenge className="!h-[6px] !w-[6px]" /> Usage-based
                </span>
              )}
            </div>
            <div className="mt-10 flex flex-wrap items-baseline gap-x-3 gap-y-1">
              <span className="bengu text-[60px] leading-[0.9] tracking-[0.01em] uppercase">
                {plan.price}
              </span>
              {plan.unit && (
                <span
                  className={cx(
                    'font-mono text-[12.5px]',
                    plan.featured ? 'text-[#ece7dd]/60' : 'text-ink-3',
                  )}
                >
                  {plan.unit}
                </span>
              )}
            </div>
            <p
              className={cx(
                'mt-4 min-h-[42px] text-[14px] leading-[1.5]',
                plan.featured ? 'text-[#ece7dd]/60' : 'text-ink-3',
              )}
            >
              {plan.note}
            </p>
            <ul
              className={cx(
                'mt-7 mb-10 border-t text-[15px]',
                plan.featured ? 'border-[#ece7dd]/20' : 'border-line-strong',
              )}
            >
              {plan.items.map((item) => (
                <li
                  key={item}
                  className={cx(
                    'flex items-center gap-3 border-b py-3',
                    plan.featured
                      ? 'border-[#ece7dd]/14 text-[#ece7dd]/90'
                      : 'border-line text-ink-2',
                  )}
                >
                  <Lozenge
                    className={cx(
                      '!h-[7px] !w-[7px]',
                      plan.featured ? 'text-heat-bright' : 'text-ink',
                    )}
                  />
                  {item}
                </li>
              ))}
            </ul>
            <div className="mt-auto">{plan.cta}</div>
          </Reveal>
        ))}
      </div>
      <Reveal>
        <p className="mt-6 font-mono text-[12.5px] text-ink-3">
          {MODEL_SALES
            ? 'Temir models are paid separately, from prepaid credit at the provider’s list price plus 20%.'
            : 'Your AI providers bill you directly, as they do today. Temir only charges for receipts.'}
        </p>
      </Reveal>
    </Section>
  );
}

/* ------------------------------------------------------------------------ faq */

const MODEL_FAQ = {
  q: 'Can I buy model access from Temir instead of opening provider accounts?',
  a: 'Yes. Temir sells 15 text, image and video models on the same agent key, paid from prepaid credit at the provider’s list price plus 20%. Budgets and receipts work the same as with your own keys.',
};

const FAQ = [
  {
    q: 'Does Temir see or store my prompts?',
    a: 'Requests pass through and are never stored. A receipt holds SHA-256 digests of the request and the response, so whoever has the original payload can prove it matches, and nobody else learns anything from it.',
  },
  {
    q: 'What happens when a budget runs out in the middle of a stream?',
    a: 'Temir reserves the minimum a call can cost before it starts, so the call that crosses the limit finishes and the next one is blocked. Set a cap per call to stop a single call from crossing it: Temir checks it against max_tokens up front.',
  },
  {
    q: 'How is this different from an LLM gateway?',
    a: 'Gateways route and cache model calls for a team. Temir limits what each agent may spend and do across LLMs, MCP tools and paid APIs alike, and gives you a receipt that someone outside your company can check.',
  },
  ...(MODEL_SALES ? [MODEL_FAQ] : []),
  {
    q: 'Can I verify receipts without Temir?',
    a: 'Yes. The public key is published at /.well-known/temir-keys.json, the verifier is MIT-licensed, and the format is plain Ed25519 over RFC 8785 canonical JSON, so it can be checked in any language.',
  },
  {
    q: 'Which providers work?',
    a: 'OpenAI and anything OpenAI-compatible (OpenRouter, Groq, Together, vLLM and others), Anthropic, any remote MCP server over Streamable HTTP, and any HTTP API you want to price per call.',
  },
  {
    q: 'What does it cost to run myself?',
    a: 'Cloudflare’s free plan covers roughly 25,000 calls a day. Past that, the Workers paid plan is $5 a month plus usage. There is no database, queue or container to run.',
  },
];

function FaqItem({ q, a, index }: { q: string; a: string; index: number }) {
  const [open, setOpen] = useState(index === 0);
  const reduce = useReducedMotion();
  return (
    <div className="border-b-[1.5px] border-ink">
      <button
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        className="group flex w-full items-center gap-5 py-5 text-left sm:py-6"
      >
        <span className="bengu num w-8 shrink-0 text-[13px] text-ink-3">
          {String(index + 1).padStart(2, '0')}
        </span>
        <span className="flex-1 text-[17px] font-medium sm:text-[19px]">{q}</span>
        <span
          className={cx(
            'grid size-9 shrink-0 place-items-center border-[1.5px] border-ink transition-colors duration-200',
            open ? 'bg-ink text-page' : 'text-ink group-hover:bg-accent group-hover:text-white',
          )}
        >
          {open ? (
            <Minus className="size-4" strokeWidth={2.4} strokeLinecap="square" />
          ) : (
            <Plus className="size-4" strokeWidth={2.4} strokeLinecap="square" />
          )}
        </span>
      </button>
      <AnimatePresence initial={false}>
        {open && (
          <motion.div
            initial={reduce ? false : { height: 0, opacity: 0 }}
            animate={{ height: 'auto', opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={{ duration: 0.4, ease: EASE }}
            className="overflow-hidden"
          >
            <p className="max-w-[680px] pb-7 pl-[52px] text-[16px] leading-[1.7] text-ink-2">{a}</p>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

export function Faq() {
  return (
    <Section tone="chalk">
      <SectionHead no="08" name="Questions" />
      <div className="mt-14 grid grid-cols-1 gap-12 sm:mt-20 lg:grid-cols-[380px_minmax(0,1fr)]">
        <Heading size="md" plain="The short" felt="answers." />
        <div className="border-t-[1.5px] border-ink">
          {FAQ.map((item, i) => (
            <FaqItem key={item.q} {...item} index={i} />
          ))}
        </div>
      </div>
    </Section>
  );
}

/* ------------------------------------------------------------------ final cta */

export function FinalCta() {
  return (
    <section data-nav="dark" className="relative overflow-hidden bg-iron text-[#ece7dd]">
      <div className="relative mx-auto max-w-[1280px] px-5 pt-6 pb-24 sm:px-8 sm:pb-32">
        <SectionHead no="09" name="Five minutes to set up" tone="dark" />
        <h2 className="sr-only">Go to sleep. Temir has the limit.</h2>
        <Carved
          lines={['Go to sleep']}
          stop
          className="mt-14 max-w-[1040px] text-[#ece7dd] [--accent:var(--color-heat-bright)] sm:mt-20"
        />
        <p
          aria-hidden
          className="display mt-1 text-[7.2vw] font-light text-[#ece7dd]/50 lg:text-[72px]"
        >
          Temir has the limit.
        </p>
        <div className="mt-10 grid grid-cols-1 gap-10 lg:grid-cols-[minmax(0,1fr)_auto] lg:items-end">
          <Reveal>
            <p className="max-w-[560px] text-[17px] leading-[1.65] text-[#ece7dd]/65 sm:text-[18.5px]">
              Create a workspace, add a provider, change one line. Your first receipt shows up live,
              and so does the first call Temir refuses.
            </p>
          </Reveal>
          <Reveal delay={0.1}>
            <div className="flex flex-wrap items-center gap-3">
              <Cta href="/start" tone="stone">
                Start free
              </Cta>
              <Cta href="/demo" tone="line-light">
                Explore the demo
              </Cta>
            </div>
          </Reveal>
        </div>
        <Reveal delay={0.15}>
          <div className="mt-20 grid grid-cols-1 border-t-[1.5px] border-[#ece7dd]/30 sm:grid-cols-3">
            {[
              { value: 0, prefix: '$', label: 'to start, on Cloudflare’s free plan' },
              { value: 10000, label: 'free receipts every month' },
              { value: 1, label: 'line of code to change' },
            ].map((stat, i) => (
              <div
                key={stat.label}
                className={cx(
                  'border-b border-[#ece7dd]/18 py-7 sm:border-b-0 sm:px-8',
                  i > 0 && 'sm:border-l sm:border-[#ece7dd]/18',
                  i === 0 && 'sm:pl-0',
                )}
              >
                <div className="bengu num text-[44px] leading-none sm:text-[56px]">
                  {stat.prefix}
                  <CountUp value={stat.value} />
                </div>
                <div className="mt-3 text-[13.5px] text-[#ece7dd]/55">{stat.label}</div>
              </div>
            ))}
          </div>
        </Reveal>
      </div>
    </section>
  );
}
