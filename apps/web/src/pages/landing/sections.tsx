import {
  ArrowRightLeft,
  Ban,
  Bot,
  Check,
  Copy,
  KeyRound,
  Lock,
  Minus,
  Plus,
  Server,
  Sparkles,
  Wrench,
} from 'lucide-react';
import { AnimatePresence, motion, useInView, useReducedMotion } from 'motion/react';
import { useEffect, useRef, useState, type ReactNode } from 'react';

import { Embers } from '../../components/embers';
import { CountUp, EASE, Reveal } from '../../components/motion';
import { GITHUB_URL } from '../../components/public-nav';
import { cx } from '../../components/ui';
import { MODEL_SALES } from '../../lib/features';
import { Cta, Eyebrow, Heading } from './kit';

/* ------------------------------------------------------------ receipt marquee */

const AGENTS = [
  ['support-bot', '#338ced'],
  ['research-agent', '#e76624'],
  ['billing-ops', '#00a888'],
  ['nightly-etl', '#d28e05'],
  ['sales-copilot', '#e24d8b'],
] as const;
const ACTIONS = [
  ['gpt-5-mini', 'openai'],
  ['claude-sonnet-5-5', 'anthropic'],
  ['create_refund', 'stripe'],
  ['search_web', 'brave'],
  ['create_issue', 'github'],
  ['gemini-4-neon', MODEL_SALES ? 'temir' : 'openrouter'],
  ['delete_repo', 'github'],
  ['flux-2-pro', MODEL_SALES ? 'temir' : 'fal'],
] as const;

/** A deterministic stream of receipt chips (illustrative traffic, same on every load). */
function chips(seed: number, n: number) {
  let s = seed;
  const rnd = () => ((s = (s * 16807) % 2147483647) - 1) / 2147483646;
  return Array.from({ length: n }, (_, i) => {
    const [agent, color] = AGENTS[Math.floor(rnd() * AGENTS.length)]!;
    const [action, route] = ACTIONS[Math.floor(rnd() * ACTIONS.length)]!;
    const denied = action === 'delete_repo' || rnd() < 0.08;
    const failover = !denied && rnd() < 0.1;
    const cost = (rnd() * 0.04 + 0.0004).toFixed(4);
    const id = Math.floor(rnd() * 0xffffffff)
      .toString(36)
      .padStart(7, '0');
    return { key: `${seed}-${i}`, agent, color, action, route, denied, failover, cost, id };
  });
}

function Chip({ c }: { c: ReturnType<typeof chips>[number] }) {
  return (
    <span className="mr-3 inline-flex h-10 shrink-0 items-center gap-2.5 rounded-full bg-white/[0.04] pr-4 pl-2 font-mono text-[12px] text-white/70 ring-1 ring-white/[0.07]">
      <span
        className={cx(
          'grid size-6 place-items-center rounded-full',
          c.denied
            ? 'bg-[#2c1414] text-[#ff8a8a]'
            : c.failover
              ? 'bg-[#29210f] text-[#f5c04a]'
              : 'bg-[#102418] text-[#66d06a]',
        )}
      >
        {c.denied ? (
          <Ban className="size-3" />
        ) : c.failover ? (
          <ArrowRightLeft className="size-3" />
        ) : (
          <Check className="size-3" />
        )}
      </span>
      <span className="size-1.5 rounded-full" style={{ background: c.color }} />
      <span className="text-white/85">{c.agent}</span>
      <span className="text-white/30">·</span>
      <span>{c.action}</span>
      <span className="text-white/30">{c.route}</span>
      <span className="text-white/85">{c.denied ? 'blocked' : `$${c.cost}`}</span>
      <span className="text-white/25">rcpt_{c.id}</span>
    </span>
  );
}

export function ReceiptMarquee() {
  const rows = [chips(7, 14), chips(31, 14)];
  return (
    <section data-nav="dark" className="relative bg-iron pt-6 pb-24" aria-label="Receipts">
      <div className="mx-auto mb-7 flex max-w-[1180px] items-center justify-between px-5 sm:px-8">
        <Eyebrow tone="dark">Every call, signed as it happens</Eyebrow>
        <span className="hidden font-mono text-[11px] tracking-[0.12em] text-white/30 uppercase sm:block">
          Illustrative traffic
        </span>
      </div>
      <div className="marquee-host fade-x space-y-3 overflow-hidden">
        {rows.map((row, r) => (
          <div
            key={r}
            className={cx('marquee', r === 1 && 'marquee-reverse')}
            style={{ ['--marquee-duration' as string]: r ? '90s' : '75s' }}
          >
            {[...row, ...row].map((c, i) => (
              <Chip key={`${c.key}-${i}`} c={c} />
            ))}
          </div>
        ))}
      </div>
    </section>
  );
}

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
    <section className="relative z-10 -mt-10 rounded-t-[40px] bg-page">
      <div className="mx-auto max-w-[1180px] px-5 pt-28 pb-28 sm:px-8 sm:pt-36">
        <Heading
          eyebrow="The problem"
          plain="Agents spend real money now."
          felt="Nobody can prove what they did."
        >
          Your agents are many, they run unattended, and they call tools that move money. The
          provider dashboard is a day late and sees one organization, not one agent.
        </Heading>
        <div className="mt-20 grid grid-cols-1 gap-x-10 gap-y-14 md:grid-cols-3">
          {PROBLEMS.map((item, i) => (
            <Reveal key={item.title} delay={i * 0.1}>
              <div className="border-t border-line-strong pt-7">
                <div className="serif text-[56px] leading-none text-ink-3/70">0{i + 1}</div>
                <h3 className="mt-6 text-[22px] font-semibold tracking-[-0.025em]">{item.title}</h3>
                <p className="mt-3 text-[16px] leading-[1.65] text-ink-2">{item.text}</p>
                <p className="mt-6 inline-flex rounded-full bg-surface-2 px-3 py-1.5 font-mono text-[11.5px] text-ink-3 ring-1 ring-line">
                  {item.proof}
                </p>
              </div>
            </Reveal>
          ))}
        </div>
      </div>
    </section>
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

function Window({
  title,
  children,
  className,
}: {
  title: string;
  children: ReactNode;
  className?: string;
}) {
  return (
    <div
      className={cx(
        'overflow-hidden rounded-[24px] border border-line bg-surface shadow-[0_40px_80px_-40px_rgb(18_18_17/0.35)]',
        className,
      )}
    >
      <div className="flex items-center gap-2 border-b border-line px-4 py-3">
        <span className="size-2.5 rounded-full bg-line-strong" />
        <span className="size-2.5 rounded-full bg-line-strong" />
        <span className="size-2.5 rounded-full bg-line-strong" />
        <span className="ml-2 font-mono text-[11.5px] text-ink-3">{title}</span>
      </div>
      {children}
    </div>
  );
}

const stagger = (i: number) => ({
  initial: { opacity: 0, y: 10 },
  animate: { opacity: 1, y: 0 },
  transition: { duration: 0.55, ease: EASE, delay: 0.08 + i * 0.08 },
});

function ProvidersPanel() {
  const rows = [
    {
      name: 'openai',
      label: 'OpenAI',
      kind: 'LLM',
      icon: Sparkles,
      note: 'fails over to openrouter',
    },
    { name: 'anthropic', label: 'Anthropic', kind: 'LLM', icon: Sparkles, note: '' },
    { name: 'github', label: 'GitHub MCP', kind: 'MCP', icon: Wrench, note: '42 tools' },
    {
      name: 'search',
      label: 'Brave Search API',
      kind: 'HTTP',
      icon: Server,
      note: '$0.005 per call',
    },
  ];
  return (
    <Window title="temir · providers">
      <ul className="divide-y divide-line">
        {rows.map((row, i) => (
          <motion.li key={row.name} {...stagger(i)} className="flex items-center gap-4 px-5 py-4">
            <span className="grid size-10 place-items-center rounded-2xl bg-surface-2 text-ink-2 ring-1 ring-line">
              <row.icon className="size-4.5" />
            </span>
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-2">
                <span className="font-mono text-[14px] font-medium">{row.name}</span>
                <span className="rounded-full bg-surface-2 px-2 py-0.5 font-mono text-[10px] text-ink-3 ring-1 ring-line">
                  {row.kind}
                </span>
              </div>
              <div className="mt-0.5 truncate text-[13px] text-ink-3">
                {row.label}
                {row.note && ` · ${row.note}`}
              </div>
            </div>
            <span className="hidden items-center gap-1.5 text-[12px] text-ink-3 sm:inline-flex">
              <Lock className="size-3" /> key encrypted
            </span>
            <motion.span
              initial={{ scale: 0 }}
              animate={{ scale: 1 }}
              transition={{ type: 'spring', stiffness: 500, damping: 22, delay: 0.3 + i * 0.1 }}
              className="grid size-6 place-items-center rounded-full bg-good-wash text-good-ink"
            >
              <Check className="size-3.5" />
            </motion.span>
          </motion.li>
        ))}
      </ul>
    </Window>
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
    <Window title="temir · agents / research-agent">
      <div className="p-5 sm:p-6">
        <motion.div {...stagger(0)} className="flex items-center gap-3">
          <span className="grid size-11 place-items-center rounded-2xl bg-[#e76624]/12 text-[#e76624]">
            <Bot className="size-5" />
          </span>
          <div>
            <div className="text-[16px] font-semibold tracking-[-0.015em]">research-agent</div>
            <div className="text-[13px] text-ink-3">anthropic, search · 4 tools</div>
          </div>
        </motion.div>
        <div className="mt-6 grid grid-cols-2 gap-3">
          {[
            ['Daily limit', '$10.00'],
            ['Cap per call', '$0.05'],
          ].map(([label, value], i) => (
            <motion.div
              key={label}
              {...stagger(i + 1)}
              className="rounded-2xl bg-surface-2 p-4 ring-1 ring-line"
            >
              <div className="text-[12px] text-ink-3">{label}</div>
              <div className="mt-1 flex items-center justify-between">
                <span className="num text-[26px] font-semibold tracking-[-0.04em]">{value}</span>
                <span className="flex gap-1 text-ink-3">
                  <Minus className="size-4" />
                  <Plus className="size-4" />
                </span>
              </div>
            </motion.div>
          ))}
        </div>
        <motion.div {...stagger(3)} className="mt-5">
          <div className="text-[12px] text-ink-3">Tools it may call</div>
          <div className="mt-2 flex flex-wrap gap-2">
            {tools.map(([tool, allowed], i) => (
              <motion.span
                key={tool}
                initial={{ opacity: 0, scale: 0.9 }}
                animate={{ opacity: 1, scale: 1 }}
                transition={{ delay: 0.4 + i * 0.07 }}
                className={cx(
                  'inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 font-mono text-[12px] ring-1',
                  allowed
                    ? 'bg-surface text-ink ring-line'
                    : 'bg-bad-wash text-bad-ink line-through ring-bad/20',
                )}
              >
                {allowed ? <Check className="size-3" /> : <Ban className="size-3" />}
                {tool}
              </motion.span>
            ))}
          </div>
        </motion.div>
        <motion.div
          {...stagger(5)}
          className="mt-6 flex items-center gap-2 rounded-2xl bg-ink px-4 py-3 font-mono text-[12.5px] text-page"
        >
          <KeyRound className="size-3.5 opacity-60" />
          <span className="min-w-0 flex-1 truncate">tmr_wACME0000001_research_a7f2c91e…</span>
          <Copy className="size-3.5 opacity-60" />
        </motion.div>
      </div>
    </Window>
  );
}

function DiffLine({ sign, children, i }: { sign: '+' | '-' | ' '; children: string; i: number }) {
  return (
    <motion.div
      {...stagger(i)}
      className={cx(
        'flex px-5',
        sign === '+' && 'bg-[#102418] text-[#b8e6bd]',
        sign === '-' && 'bg-[#2c1414] text-[#f2b8b8] line-through decoration-[#f2b8b8]/40',
        sign === ' ' && 'text-white/55',
      )}
    >
      <span className="w-5 shrink-0 select-none opacity-60">{sign}</span>
      <span className="whitespace-pre">{children}</span>
    </motion.div>
  );
}

function CodePanel() {
  return (
    <div className="space-y-4">
      <div className="overflow-hidden rounded-[24px] bg-iron-2 font-mono text-[12.5px] leading-[1.9] shadow-[0_40px_80px_-40px_rgb(0_0_0/0.6)] ring-1 ring-black/5 sm:text-[13px]">
        <div className="flex items-center gap-2 border-b border-white/[0.07] px-4 py-3">
          <span className="size-2.5 rounded-full bg-white/15" />
          <span className="size-2.5 rounded-full bg-white/15" />
          <span className="size-2.5 rounded-full bg-white/15" />
          <span className="ml-2 text-[11.5px] text-white/40">agent.ts</span>
        </div>
        <div className="overflow-x-auto py-4">
          <DiffLine sign=" " i={0}>
            {'const client = new OpenAI({'}
          </DiffLine>
          <DiffLine sign="-" i={1}>
            {"  baseURL: 'https://api.openai.com/v1',"}
          </DiffLine>
          <DiffLine sign="-" i={2}>
            {'  apiKey: process.env.OPENAI_API_KEY,'}
          </DiffLine>
          <DiffLine sign="+" i={3}>
            {"  baseURL: 'https://temir.ai/p/openai',"}
          </DiffLine>
          <DiffLine sign="+" i={4}>
            {'  apiKey: process.env.TEMIR_AGENT_KEY,'}
          </DiffLine>
          <DiffLine sign=" " i={5}>
            {'});'}
          </DiffLine>
        </div>
      </div>
      <motion.div
        {...stagger(7)}
        className="overflow-hidden rounded-[24px] border border-line bg-surface font-mono text-[12.5px] leading-[1.9]"
      >
        <div className="border-b border-line px-5 py-3 text-[11.5px] text-ink-3">
          response headers
        </div>
        <div className="px-5 py-4 text-ink-2">
          {[
            ['temir-receipt-id', 'rcpt_7Hq2mXc9VbN4tKpR2sLw8e'],
            ['temir-cost-usd', '0.000881'],
            ['temir-budget-remaining-usd', '9.587119'],
          ].map(([k, v], i) => (
            <motion.div key={k} {...stagger(8 + i)} className="truncate">
              <span className="text-ink">{k}:</span> {v}
            </motion.div>
          ))}
        </div>
      </motion.div>
    </div>
  );
}

const PANELS = [ProvidersPanel, AgentPanel, CodePanel];

function Step({
  index,
  active,
  onActive,
}: {
  index: number;
  active: boolean;
  onActive: (i: number) => void;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const inView = useInView(ref, { margin: '-45% 0px -45% 0px' });
  useEffect(() => {
    if (inView) onActive(index);
  }, [inView, index, onActive]);
  const step = STEPS[index]!;
  const Panel = PANELS[index]!;
  return (
    <div ref={ref} className="flex min-h-0 flex-col justify-center py-10 lg:min-h-[72vh] lg:py-0">
      <div
        className={cx(
          'transition-[opacity,filter] duration-700',
          active ? 'opacity-100' : 'lg:opacity-30 lg:blur-[1px]',
        )}
      >
        <div className="flex items-center gap-3">
          <span
            className={cx(
              'num grid size-9 place-items-center rounded-full text-[13px] font-semibold transition-colors duration-500',
              active ? 'bg-ink text-page' : 'bg-surface-2 text-ink-3 ring-1 ring-line',
            )}
          >
            {index + 1}
          </span>
          <span className="eyebrow text-ink-3">Step {index + 1} of 3</span>
        </div>
        <h3 className="mt-6 text-[32px] leading-[1.05] font-semibold tracking-[-0.04em] sm:text-[40px]">
          {step.title}
        </h3>
        <p className="mt-4 max-w-[440px] text-[17px] leading-[1.65] text-ink-2">{step.text}</p>
      </div>
      <div className="mt-8 lg:hidden">
        <Reveal>
          <Panel />
        </Reveal>
      </div>
    </div>
  );
}

export function HowItWorks() {
  const [active, setActive] = useState(0);
  const Panel = PANELS[active]!;
  return (
    <section id="how" className="scroll-mt-20 bg-page">
      <div className="mx-auto max-w-[1180px] px-5 pb-20 sm:px-8 lg:pb-10">
        <Heading eyebrow="How it works" plain="Change one line." felt="Keep your code.">
          No SDK, no agent framework to adopt. Temir speaks the OpenAI, Anthropic and MCP protocols
          your agents already use.
        </Heading>
        <div className="mt-10 grid grid-cols-1 gap-16 lg:mt-0 lg:grid-cols-[minmax(0,0.85fr)_minmax(0,1fr)]">
          <div>
            {STEPS.map((_, i) => (
              <Step key={i} index={i} active={active === i} onActive={setActive} />
            ))}
          </div>
          <div className="relative hidden lg:block">
            <div className="sticky top-[16vh] flex h-[72vh] items-center">
              <div className="absolute -inset-10 -z-0 rounded-[48px] bg-[radial-gradient(60%_60%_at_50%_50%,rgb(255_106_44/0.10),transparent)]" />
              <div className="relative w-full">
                <AnimatePresence mode="wait">
                  <motion.div
                    key={active}
                    initial={{ opacity: 0, y: 24, filter: 'blur(8px)' }}
                    animate={{ opacity: 1, y: 0, filter: 'blur(0px)' }}
                    exit={{ opacity: 0, y: -16, filter: 'blur(6px)' }}
                    transition={{ duration: 0.5, ease: EASE }}
                  >
                    <Panel />
                  </motion.div>
                </AnimatePresence>
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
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
    <section className="overflow-hidden bg-surface">
      <div className="mx-auto max-w-[1180px] px-5 pt-28 pb-14 sm:px-8 sm:pt-36">
        <div className="flex flex-col justify-between gap-10 lg:flex-row lg:items-end">
          <Heading eyebrow="Temir models" plain="One key." felt="Fifteen models.">
            No provider accounts? Use ours. Text, image and video on the same agent key, paid from
            prepaid credit at the provider’s list price plus 20%. Budgets and receipts work exactly
            the same.
          </Heading>
          <Reveal delay={0.2} className="shrink-0">
            <Cta href="/models" tone="ink">
              Models and prices
            </Cta>
          </Reveal>
        </div>
      </div>
      <div className="marquee-host fade-x space-y-4 pb-28 sm:pb-36">
        {MODEL_GROUPS.map((group, r) => {
          const reps = Math.ceil(9 / group.names.length);
          const names = Array.from({ length: reps }, () => group.names).flat();
          return (
            <div
              key={group.label}
              className={cx('marquee', r % 2 === 1 && 'marquee-reverse')}
              style={{ ['--marquee-duration' as string]: `${50 + r * 12}s` }}
            >
              {[...names, ...names].map((name, i) => (
                <span
                  key={`${name}-${i}`}
                  className="mr-4 inline-flex h-[68px] shrink-0 items-center gap-3 rounded-full border border-line bg-page pr-7 pl-3 text-[20px] font-medium tracking-[-0.02em] transition-colors hover:border-line-strong sm:text-[24px]"
                >
                  <span className="grid h-11 min-w-11 place-items-center rounded-full bg-surface px-3 font-mono text-[10.5px] font-medium tracking-[0.12em] text-ink-3 uppercase ring-1 ring-line">
                    {group.label}
                  </span>
                  {name}
                </span>
              ))}
            </div>
          );
        })}
      </div>
    </section>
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
          tone="outline"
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
        <Cta href="/start" size="md" className="w-full">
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
        <Cta href={`${GITHUB_URL}/discussions`} tone="outline" size="md" className="w-full">
          Get in touch
        </Cta>
      ),
    },
  ];
  return (
    <section id="pricing" className="scroll-mt-20 bg-page">
      <div className="mx-auto max-w-[1180px] px-5 py-28 sm:px-8 sm:py-36">
        <Heading eyebrow="Pricing" plain="Pay for receipts." felt="Not for seats." align="center">
          Self-host it for free, or let us run it and pay only for the calls your agents make.
        </Heading>
        <div className="mt-16 grid grid-cols-1 gap-4 lg:grid-cols-3 lg:items-stretch">
          {plans.map((plan, i) => (
            <Reveal key={plan.name} delay={i * 0.08}>
              <div
                className={cx(
                  'relative flex h-full flex-col overflow-hidden rounded-[28px] p-7 sm:p-8',
                  plan.featured
                    ? 'bg-iron text-white shadow-[0_40px_80px_-30px_rgb(255_90_31/0.45)]'
                    : 'border border-line bg-surface',
                )}
              >
                {plan.featured && (
                  <div
                    aria-hidden
                    className="pointer-events-none absolute -top-24 -right-24 size-72 rounded-full bg-[radial-gradient(closest-side,rgb(255_96_32/0.45),transparent)]"
                  />
                )}
                <div className="relative flex items-center justify-between">
                  <h3 className="text-[16px] font-semibold">{plan.name}</h3>
                  {plan.featured && (
                    <span className="rounded-full bg-white/10 px-2.5 py-1 font-mono text-[10.5px] tracking-[0.1em] text-white/80 uppercase">
                      Usage-based
                    </span>
                  )}
                </div>
                <div className="relative mt-8 flex items-baseline gap-2">
                  <span className="text-[52px] leading-none font-semibold tracking-[-0.05em]">
                    {plan.price}
                  </span>
                  {plan.unit && (
                    <span
                      className={cx('text-[14px]', plan.featured ? 'text-white/55' : 'text-ink-3')}
                    >
                      {plan.unit}
                    </span>
                  )}
                </div>
                <p
                  className={cx(
                    'relative mt-2 text-[14px]',
                    plan.featured ? 'text-white/55' : 'text-ink-3',
                  )}
                >
                  {plan.note}
                </p>
                <ul className="relative mt-8 mb-10 space-y-3.5 text-[15px]">
                  {plan.items.map((item) => (
                    <li key={item} className="flex items-start gap-3">
                      <span
                        className={cx(
                          'mt-0.5 grid size-5 shrink-0 place-items-center rounded-full',
                          plan.featured ? 'bg-accent text-white' : 'bg-ink text-page',
                        )}
                      >
                        <Check className="size-3" strokeWidth={3} />
                      </span>
                      <span className={plan.featured ? 'text-white/85' : 'text-ink-2'}>{item}</span>
                    </li>
                  ))}
                </ul>
                <div className="relative mt-auto">{plan.cta}</div>
              </div>
            </Reveal>
          ))}
        </div>
        <Reveal>
          <p className="mt-8 text-center text-[14px] text-ink-3">
            {MODEL_SALES
              ? 'Temir models are paid separately, from prepaid credit at the provider’s list price plus 20%.'
              : 'Your AI providers bill you directly, as they do today. Temir only charges for receipts.'}
          </p>
        </Reveal>
      </div>
    </section>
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
    <div className="border-b border-line">
      <button
        className="group flex w-full items-center justify-between gap-6 py-6 text-left"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
      >
        <span className="text-[18px] font-medium tracking-[-0.02em] sm:text-[20px]">{q}</span>
        <span
          className={cx(
            'grid size-9 shrink-0 place-items-center rounded-full ring-1 transition-[background,color,transform] duration-500 ease-[cubic-bezier(0.22,1,0.36,1)]',
            open
              ? 'rotate-45 bg-ink text-page ring-ink'
              : 'text-ink-2 ring-line group-hover:ring-line-strong',
          )}
        >
          <Plus className="size-4" />
        </span>
      </button>
      <AnimatePresence initial={false}>
        {open && (
          <motion.div
            initial={reduce ? false : { height: 0, opacity: 0 }}
            animate={{ height: 'auto', opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={{ duration: 0.45, ease: EASE }}
            className="overflow-hidden"
          >
            <p className="max-w-[680px] pb-7 text-[16px] leading-[1.7] text-ink-2">{a}</p>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

export function Faq() {
  return (
    <section className="bg-surface">
      <div className="mx-auto grid max-w-[1180px] grid-cols-1 gap-14 px-5 py-28 sm:px-8 sm:py-36 lg:grid-cols-[380px_minmax(0,1fr)]">
        <Heading eyebrow="Questions" plain="The short" felt="answers." />
        <div className="border-t border-line">
          {FAQ.map((item, i) => (
            <FaqItem key={item.q} {...item} index={i} />
          ))}
        </div>
      </div>
    </section>
  );
}

/* ------------------------------------------------------------------ final cta */

export function FinalCta() {
  return (
    <section data-nav="dark" className="grain relative overflow-hidden bg-iron text-white">
      <Embers heat={0.18} density={0.8} />
      <div
        aria-hidden
        className="pointer-events-none absolute -bottom-[30%] left-1/2 h-[90%] w-[120%] -translate-x-1/2 rounded-[50%] bg-[radial-gradient(closest-side,rgb(255_96_32/0.32),transparent)]"
      />
      <div
        aria-hidden
        className="pointer-events-none absolute inset-x-0 bottom-0 h-40 bg-[linear-gradient(to_bottom,transparent,var(--color-iron))]"
      />
      <div className="relative mx-auto max-w-[1180px] px-5 py-36 text-center sm:px-8 sm:py-48">
        <Heading
          eyebrow="Five minutes to set up"
          plain="Go to sleep."
          felt="Temir has the limit."
          tone="dark"
          align="center"
        >
          Create a workspace, add a provider, change one line. Your first receipt shows up live, and
          so does the first call Temir refuses.
        </Heading>
        <Reveal delay={0.3}>
          <div className="mt-11 flex flex-wrap items-center justify-center gap-3">
            <Cta href="/start">Start free</Cta>
            <Cta href="/demo" tone="glass">
              Explore the demo
            </Cta>
          </div>
        </Reveal>
        <Reveal delay={0.4}>
          <div className="mx-auto mt-20 grid max-w-[760px] grid-cols-3 gap-6 border-t border-white/10 pt-10">
            {[
              { value: 0, prefix: '$', label: 'to start, on Cloudflare’s free plan' },
              { value: 10000, label: 'free receipts every month' },
              { value: 1, label: 'line of code to change' },
            ].map((stat) => (
              <div key={stat.label}>
                <div className="num text-[34px] font-semibold tracking-[-0.04em] sm:text-[44px]">
                  {stat.prefix}
                  <CountUp value={stat.value} />
                </div>
                <div className="mt-1 text-[13px] text-white/50">{stat.label}</div>
              </div>
            ))}
          </div>
        </Reveal>
      </div>
    </section>
  );
}
