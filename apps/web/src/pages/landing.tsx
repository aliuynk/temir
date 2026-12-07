import {
  createSigner,
  generateSigningJwk,
  receiptHash,
  signReceipt,
  verifyReceipt,
  type DenyReason,
  type ReceiptPayload,
  type SignedReceipt,
  type Signer,
} from 'temir-receipt';
import {
  ArrowRight,
  ArrowRightLeft,
  BadgeCheck,
  Ban,
  Check,
  ChevronDown,
  Cloud,
  Gauge,
  KeyRound,
  ListChecks,
  ReceiptText,
  Repeat,
  ShieldCheck,
  Siren,
  Sparkles,
  SquareTerminal,
  Wallet,
} from 'lucide-react';
import { useEffect, useRef, useState, type ReactNode } from 'react';

import { PublicFooter, PublicNav } from '../components/public-nav';
import { ReceiptPaper, type VerifyState } from '../components/receipt-paper';
import { Button, cx } from '../components/ui';
import { REASONS, usd } from '../lib/format';
import { Link, navigate } from '../lib/router';

/* ------------------------------------------------------------------ hero feed */

interface HeroEvent {
  agent: string;
  color: string;
  route: string;
  kind: 'llm' | 'tool' | 'http';
  target: string;
  model?: string;
  tool?: string;
  input?: number;
  output?: number;
  cost: number;
  ms: number;
  limit: number;
  failover?: { from: string; status: number };
  deny?: DenyReason;
}

const HERO_EVENTS: HeroEvent[] = [
  {
    agent: 'support-bot',
    color: '#338ced',
    route: 'openai',
    kind: 'llm',
    target: '/chat/completions',
    model: 'gpt-5-mini',
    input: 1820,
    output: 213,
    cost: 881,
    ms: 612,
    limit: 5_000_000,
  },
  {
    agent: 'billing-ops',
    color: '#00a888',
    route: 'stripe',
    kind: 'tool',
    target: '/mcp',
    tool: 'create_refund',
    cost: 20_000,
    ms: 284,
    limit: 20_000_000,
  },
  {
    agent: 'research-agent',
    color: '#e76624',
    route: 'anthropic',
    kind: 'llm',
    target: '/v1/messages',
    model: 'claude-sonnet-5-5',
    input: 6400,
    output: 910,
    cost: 21_900,
    ms: 2140,
    limit: 10_000_000,
  },
  {
    agent: 'support-bot',
    color: '#338ced',
    route: 'github',
    kind: 'tool',
    target: '/mcp',
    tool: 'delete_repo',
    cost: 0,
    ms: 0,
    limit: 5_000_000,
    deny: 'tool_not_allowed',
  },
  {
    agent: 'support-bot',
    color: '#338ced',
    route: 'openai',
    kind: 'llm',
    target: '/chat/completions',
    model: 'gpt-5-mini',
    input: 2410,
    output: 388,
    cost: 1_378,
    ms: 1530,
    limit: 5_000_000,
    failover: { from: 'openai', status: 503 },
  },
  {
    agent: 'nightly-etl',
    color: '#d28e05',
    route: 'openai',
    kind: 'llm',
    target: '/chat/completions',
    model: 'gpt-5-nano',
    cost: 0,
    ms: 0,
    limit: 3_000_000,
    deny: 'budget_exceeded',
  },
  {
    agent: 'research-agent',
    color: '#e76624',
    route: 'search',
    kind: 'http',
    target: '/web/search',
    cost: 5_000,
    ms: 341,
    limit: 10_000_000,
  },
];

const START_SPEND: Record<string, number> = {
  'support-bot': 3_412_000,
  'billing-ops': 6_120_000,
  'research-agent': 7_380_000,
  'nightly-etl': 2_999_400,
};

interface FeedLine {
  key: string;
  time: string;
  event: HeroEvent;
}

const randomHex = () =>
  [...crypto.getRandomValues(new Uint8Array(32))]
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');

function useHeroFeed() {
  const [lines, setLines] = useState<FeedLine[]>([]);
  const [receipt, setReceipt] = useState<SignedReceipt | null>(null);
  const [verify, setVerify] = useState<VerifyState>({ state: 'checking' });
  const state = useRef<{
    signer?: Signer;
    seq: number;
    prev: string | null;
    i: number;
    spend: Record<string, number>;
  }>({ seq: 41_207, prev: null, i: 0, spend: { ...START_SPEND } });

  useEffect(() => {
    let alive = true;
    let timer: ReturnType<typeof setTimeout>;
    const s = state.current;

    const tick = async () => {
      s.signer ??= await createSigner(await generateSigningJwk());
      const event = HERO_EVENTS[s.i % HERO_EVENTS.length]!;
      s.i += 1;
      const before = s.spend[event.agent] ?? 0;
      const charged = event.deny ? 0 : event.cost;
      s.spend[event.agent] = before + charged;
      const now = new Date();
      const attempts = event.failover
        ? [
            { route: event.failover.from, status: event.failover.status, ms: 180 },
            { route: 'openrouter', status: 200, ms: event.ms },
          ]
        : [{ route: event.route, status: 200, ms: event.ms }];
      const payload: ReceiptPayload = {
        v: 'temir.receipt/2',
        id: `rcpt_${randomHex().slice(0, 22)}`,
        iss: 'https://temir.example.dev',
        ws: 'wACME0000001',
        seq: ++s.seq,
        prev: s.prev ?? `sha256:${randomHex()}`,
        issued_at: now.toISOString(),
        agent: { id: `agt_${event.agent}`, name: event.agent },
        action: {
          kind: event.kind,
          route: event.route,
          method: 'POST',
          target: event.target,
          ...(event.model ? { model: event.model } : {}),
          ...(event.tool ? { tool: event.tool } : {}),
        },
        decision: event.deny ? 'deny' : 'allow',
        ...(event.deny
          ? { reason: event.deny }
          : {
              outcome: {
                status: 200,
                ok: true,
                latency_ms: attempts.reduce((n, a) => n + a.ms, 0),
                attempts,
                failover: !!event.failover,
              },
            }),
        ...(event.input && !event.deny
          ? { usage: { input_tokens: event.input, output_tokens: event.output } }
          : {}),
        cost: {
          usd_micros: charged,
          basis: event.deny ? 'none' : event.kind === 'llm' ? 'tokens' : 'per_call',
        },
        budget: [
          {
            scope: 'day',
            limit_usd_micros: event.limit,
            spent_before: before,
            spent_after: before + charged,
          },
        ],
        digests: {
          request: `sha256:${randomHex()}`,
          ...(event.deny ? {} : { response: `sha256:${randomHex()}` }),
          policy: `sha256:${randomHex()}`,
        },
      };
      const signed = await signReceipt(payload, s.signer);
      s.prev = await receiptHash(signed);
      if (!alive) return;
      setLines((current) =>
        [{ key: payload.id, time: now.toLocaleTimeString('en-GB'), event }, ...current].slice(0, 7),
      );
      setReceipt(signed);
      setVerify({ state: 'checking' });
      const result = await verifyReceipt(signed, s.signer.publicJwk);
      setTimeout(
        () =>
          alive &&
          setVerify(
            result.ok ? { state: 'valid' } : { state: 'invalid', problems: result.problems },
          ),
        550,
      );
      timer = setTimeout(() => void tick(), s.i < 5 ? 60 : 2600);
    };
    void tick();
    return () => {
      alive = false;
      clearTimeout(timer);
    };
  }, []);

  return { lines, receipt, verify };
}

function FeedStatus({ event }: { event: HeroEvent }) {
  if (event.deny) {
    const code = event.deny === 'budget_exceeded' ? 402 : 403;
    return (
      <span className="inline-flex items-center gap-1 rounded bg-[#2e1414] px-1.5 py-0.5 text-[11px] font-semibold text-[#ff7b7b]">
        <Ban className="size-3" /> {code} {REASONS[event.deny].short}
      </span>
    );
  }
  if (event.failover) {
    return (
      <span className="inline-flex items-center gap-1 rounded bg-[#2b2310] px-1.5 py-0.5 text-[11px] font-semibold text-[#f5c04a]">
        <ArrowRightLeft className="size-3" /> {event.failover.status}→200
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1 rounded bg-[#12261a] px-1.5 py-0.5 text-[11px] font-semibold text-[#53c556]">
      <Check className="size-3" /> 200
    </span>
  );
}

function HeroVisual() {
  const { lines, receipt, verify } = useHeroFeed();
  return (
    <div className="relative mx-auto w-full max-w-[640px] sm:pr-[236px] lg:mx-0">
      <div className="overflow-hidden rounded-2xl border border-white/10 bg-[#141311]/90 shadow-[0_40px_80px_-30px_rgba(0,0,0,0.8)] backdrop-blur">
        <div className="flex items-center justify-between border-b border-white/10 px-4 py-2.5">
          <div className="flex items-center gap-2 text-[12px] font-medium text-[#a8a498]">
            <span className="live-dot" />
            Live traffic
          </div>
        </div>
        <ul className="h-[372px] overflow-hidden px-2 py-2 font-mono text-[12px] sm:pr-[44px]">
          {lines.map((line, index) => (
            <li
              key={line.key}
              className={cx(
                'rounded-lg px-2.5 py-[9px] text-[#d6d2c8]',
                index === 0 && 'animate-rise bg-white/[0.05]',
              )}
              style={{ opacity: 1 - index * 0.1 }}
            >
              <div className="flex items-center gap-2">
                <span
                  className="size-1.5 shrink-0 rounded-full"
                  style={{ background: line.event.color }}
                />
                <span className="min-w-0 flex-1 truncate">{line.event.agent}</span>
                <FeedStatus event={line.event} />
              </div>
              <div className="mt-1 flex items-center gap-2 pl-3.5 text-[11.5px]">
                <span className="min-w-0 flex-1 truncate text-[#8f8b80]">
                  {line.event.route} · {line.event.tool ?? line.event.model ?? line.event.target}
                </span>
                <span className="num text-[#ece9e1]">
                  {line.event.deny ? 'blocked' : usd(line.event.cost)}
                </span>
              </div>
            </li>
          ))}
        </ul>
      </div>
      <div className="pointer-events-none absolute -top-8 right-0 hidden w-[284px] rotate-[2deg] drop-shadow-[0_24px_30px_rgba(0,0,0,0.55)] sm:block">
        {receipt && (
          <ReceiptPaper
            key={receipt.payload.id}
            receipt={receipt}
            verify={verify}
            className="animate-print !max-w-none !px-5 !text-[11.5px]"
          />
        )}
      </div>
    </div>
  );
}

/* ---------------------------------------------------------------- sections */

function Eyebrow({ children }: { children: ReactNode }) {
  return (
    <div className="mb-3 text-[13px] font-semibold tracking-[0.02em] text-accent-ink">
      {children}
    </div>
  );
}

function SectionTitle({
  eyebrow,
  title,
  children,
}: {
  eyebrow: string;
  title: ReactNode;
  children?: ReactNode;
}) {
  return (
    <div className="max-w-[680px]">
      <Eyebrow>{eyebrow}</Eyebrow>
      <h2 className="text-[34px] leading-[1.1] font-semibold tracking-[-0.03em] text-balance sm:text-[42px]">
        {title}
      </h2>
      {children && (
        <p className="mt-4 text-[17px] leading-relaxed text-ink-2 text-pretty">{children}</p>
      )}
    </div>
  );
}

const PROBLEMS = [
  {
    icon: Siren,
    title: 'Runaway loops',
    text: 'An agent retries a failing tool all night. The provider dashboard shows it tomorrow, as one number for the whole organization.',
  },
  {
    icon: KeyRound,
    title: 'Keys with no limits',
    text: 'Provider keys have org-wide limits at best. You cannot give the support bot $5 a day and the research agent $50.',
  },
  {
    icon: ReceiptText,
    title: 'Logs nobody else trusts',
    text: 'When a customer asks whether your agent issued that refund, your own logs are your word against theirs.',
  },
];

const FEATURES = [
  {
    icon: Wallet,
    title: 'Hard budgets',
    text: 'Daily and monthly limits per agent, plus a per-call cap. Checked before the request leaves, not on next month’s invoice.',
  },
  {
    icon: ListChecks,
    title: 'Tool allowlists for MCP',
    text: 'Blocked tools are removed from tools/list, so the model never sees them. If it tries anyway, it gets a readable error.',
  },
  {
    icon: ShieldCheck,
    title: 'Signed receipts',
    text: 'Ed25519 over canonical JSON, chained by hash, sealed by checkpoints. Edited, dropped or reordered receipts fail verification.',
  },
  {
    icon: Repeat,
    title: 'Failover',
    text: 'A 429 or 5xx from one provider retries on the next one you chose, with model names mapped. Still one call, one receipt.',
  },
  {
    icon: Gauge,
    title: 'Live dashboard',
    text: 'Spend by agent by hour, budgets about to run out, every receipt as it is signed, and a switch to pause any agent.',
  },
  {
    icon: Cloud,
    title: 'Runs on your Cloudflare',
    text: 'One Worker and one Durable Object per workspace. The free plan is enough to start; production fits in the $5 plan.',
  },
];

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

const FAQ = [
  {
    q: 'Does Temir see or store my prompts?',
    a: 'Requests pass through and are never stored. A receipt holds SHA-256 digests of the request and the response, so whoever has the original payload can prove it matches, and nobody else learns anything from it.',
  },
  {
    q: 'What happens when a budget runs out in the middle of a stream?',
    a: 'Temir reserves the minimum a call can cost before it starts, so the call that crosses the limit finishes and the next one is blocked. Set a per-call cap to stop a single call from crossing it: Temir checks it against max_tokens up front.',
  },
  {
    q: 'How is this different from an LLM gateway?',
    a: 'Gateways route and cache model calls for a team. Temir limits what each agent may spend and do across LLMs, MCP tools and paid APIs alike, and gives you a receipt that someone outside your company can check.',
  },
  {
    q: 'Can I buy model access from Temir instead of opening provider accounts?',
    a: 'Yes. Temir sells 15 text, image and video models on the same agent key, paid from prepaid credit at the provider’s list price plus 20%. Budgets and receipts work the same as with your own keys.',
  },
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

function DiffLine({ sign, children }: { sign: '+' | '-' | ' '; children: string }) {
  return (
    <div
      className={cx(
        'flex px-4',
        sign === '+' && 'bg-[#12261a] text-[#b8e6bd]',
        sign === '-' && 'bg-[#2e1414] text-[#f2b8b8]',
        sign === ' ' && 'text-[#a8a498]',
      )}
    >
      <span className="w-5 shrink-0 select-none opacity-60">{sign}</span>
      <span className="whitespace-pre">{children}</span>
    </div>
  );
}

function Pricing() {
  const plans = [
    {
      name: 'Self-hosted',
      price: '$0',
      note: 'MIT license, your Cloudflare account',
      items: [
        'Every feature on this page',
        'Your own signing key',
        'Unlimited agents and providers',
        'Community support on GitHub',
      ],
      cta: (
        <a
          href="https://github.com/aliuynk/temir#self-host-in-five-minutes"
          target="_blank"
          rel="noreferrer"
          className="block"
        >
          <Button className="w-full">Deploy it yourself</Button>
        </a>
      ),
    },
    {
      name: 'Cloud',
      price: '$0.50',
      unit: 'per 1,000 receipts',
      note: 'First 10,000 receipts every month are free',
      items: [
        'Hosted and updated for you',
        'Budget alerts to Slack or any webhook',
        '90-day retention, export any time',
        'Public receipt pages on your domain',
      ],
      featured: true,
      cta: (
        <Button variant="primary" className="w-full" onClick={() => navigate('/start')}>
          Start free
        </Button>
      ),
    },
    {
      name: 'Enterprise',
      price: 'Talk to us',
      note: 'For regulated teams and platforms',
      items: [
        'Signing keys in your KMS',
        'Longer retention and legal hold',
        'SSO and audit export',
        'Uptime commitment',
      ],
      cta: (
        <a
          href="https://github.com/aliuynk/temir/discussions"
          target="_blank"
          rel="noreferrer"
          className="block"
        >
          <Button className="w-full">Get in touch</Button>
        </a>
      ),
    },
  ];
  return (
    <div className="mt-12 grid grid-cols-1 gap-4 lg:grid-cols-3">
      {plans.map((plan) => (
        <div
          key={plan.name}
          className={cx(
            'flex flex-col rounded-2xl border bg-surface p-6',
            plan.featured
              ? 'border-accent/40 shadow-[0_24px_48px_-28px_rgba(255,90,31,0.45)] ring-1 ring-accent/20'
              : 'border-line',
          )}
        >
          <div className="flex items-center justify-between">
            <h3 className="text-[15px] font-semibold">{plan.name}</h3>
            {plan.featured && (
              <span className="rounded-md bg-accent-wash px-2 py-0.5 text-xs font-semibold text-accent-ink">
                Usage-based
              </span>
            )}
          </div>
          <div className="mt-4 flex items-baseline gap-2">
            <span className="text-[36px] font-semibold tracking-[-0.03em]">{plan.price}</span>
            {plan.unit && <span className="text-sm text-ink-3">{plan.unit}</span>}
          </div>
          <p className="mt-1 text-[13px] text-ink-3">{plan.note}</p>
          <ul className="mt-6 mb-8 space-y-2.5 text-[14px]">
            {plan.items.map((item) => (
              <li key={item} className="flex items-start gap-2.5">
                <Check className="mt-0.5 size-4 shrink-0 text-good-ink" />
                {item}
              </li>
            ))}
          </ul>
          <div className="mt-auto">{plan.cta}</div>
        </div>
      ))}
    </div>
  );
}

export function LandingPage() {
  return (
    <div className="bg-page">
      {/* Hero */}
      <section className="dark relative overflow-hidden bg-[#0e0e0d] text-ink">
        <div className="grid-bg pointer-events-none absolute inset-0 [mask-image:radial-gradient(ellipse_at_70%_20%,black,transparent_70%)]" />
        <div className="pointer-events-none absolute -top-40 right-[-10%] size-[640px] rounded-full bg-[radial-gradient(circle,rgba(255,106,44,0.22),transparent_65%)]" />
        <PublicNav tone="light" />
        <div className="relative mx-auto grid grid-cols-1 max-w-[1200px] items-center gap-14 px-5 pt-14 pb-28 sm:px-8 lg:grid-cols-[minmax(0,1fr)_minmax(0,640px)] lg:pt-20 lg:pb-28">
          <div className="animate-rise">
            <Link
              href="/models"
              className="mb-6 inline-flex items-center gap-2 rounded-full border border-white/10 bg-white/[0.04] py-1 pr-3 pl-1 text-[13px] text-[#c9c5ba] transition-colors hover:border-white/20 hover:text-white"
            >
              <span className="rounded-full bg-accent px-2 py-0.5 text-[11px] font-semibold text-white">
                New
              </span>
              15 models on one Temir key
              <ArrowRight className="size-3.5" />
            </Link>
            <h1 className="text-[44px] leading-[1.02] font-semibold tracking-[-0.04em] text-balance text-white sm:text-[60px]">
              Every agent gets a budget. Every call gets a receipt.
            </h1>
            <p className="mt-6 max-w-[540px] text-[18px] leading-relaxed text-[#b9b5aa] text-pretty">
              Temir sits between your AI agents and the APIs they pay for. It blocks calls past the
              budget, fails over when a provider is down, and signs a receipt for every call that
              anyone can verify.
            </p>
            <div className="mt-9 flex flex-wrap items-center gap-3">
              <Button
                size="lg"
                variant="primary"
                onClick={() => navigate('/demo')}
                icon={<Gauge className="size-4" />}
              >
                Open the live demo
              </Button>
              <Button
                size="lg"
                variant="ghost"
                className="!text-[#ece9e1] ring-1 ring-white/15 hover:!bg-white/10"
                onClick={() => navigate('/start')}
              >
                Start free <ArrowRight className="size-4" />
              </Button>
            </div>
            <p className="mt-6 text-[13px] text-[#7a766c]">
              One base URL change. No SDK. Works with OpenAI, Anthropic, MCP servers and any HTTP
              API.
            </p>
          </div>
          <HeroVisual />
        </div>
      </section>

      {/* Problem */}
      <section className="mx-auto max-w-[1200px] px-5 py-24 sm:px-8">
        <SectionTitle
          eyebrow="The problem"
          title="Agents spend real money now. Nobody can say how much, or prove what they did."
        >
          Provider dashboards are per organization and a day late. Your agents are many, they run
          unattended, and they call tools that move money.
        </SectionTitle>
        <div className="mt-12 grid grid-cols-1 gap-4 md:grid-cols-3">
          {PROBLEMS.map(({ icon: Icon, title, text }) => (
            <div key={title} className="rounded-2xl border border-line bg-surface p-6">
              <Icon className="size-5 text-accent" />
              <h3 className="mt-4 text-[17px] font-semibold tracking-[-0.01em]">{title}</h3>
              <p className="mt-2 text-[14.5px] leading-relaxed text-ink-2">{text}</p>
            </div>
          ))}
        </div>
      </section>

      {/* How it works */}
      <section id="how" className="border-y border-line bg-surface">
        <div className="mx-auto grid grid-cols-1 max-w-[1200px] gap-14 px-5 py-24 sm:px-8 lg:grid-cols-2 lg:items-center">
          <div>
            <SectionTitle eyebrow="How it works" title="Change one line. Keep your code." />
            <ol className="mt-10 space-y-7">
              {[
                [
                  'Add your providers',
                  'OpenAI, Anthropic, an MCP server, any paid API. Their keys are encrypted and stay in Temir.',
                ],
                [
                  'Create an agent',
                  'Give it a daily budget, the providers it may use and the tools it may call. It gets its own Temir key.',
                ],
                [
                  'Point the agent at Temir',
                  'Swap the base URL and the key. Every call is now checked, metered, failed over if needed, and receipted.',
                ],
              ].map(([title, text], i) => (
                <li key={title} className="flex gap-4">
                  <span className="num grid size-8 shrink-0 place-items-center rounded-full bg-ink text-[13px] font-semibold text-page">
                    {i + 1}
                  </span>
                  <div>
                    <h3 className="text-[16px] font-semibold">{title}</h3>
                    <p className="mt-1 text-[14.5px] leading-relaxed text-ink-2">{text}</p>
                  </div>
                </li>
              ))}
            </ol>
          </div>
          <div className="space-y-4">
            <div className="overflow-hidden rounded-2xl border border-[#2c2a27] bg-[#1f1d1a] font-mono text-[13px] leading-[1.75] shadow-[0_30px_60px_-30px_rgba(0,0,0,0.5)]">
              <div className="border-b border-[#2c2a27] px-4 py-2.5 text-[12px] text-[#8f8b80]">
                agent.ts
              </div>
              <div className="py-3">
                <DiffLine sign=" ">{'const client = new OpenAI({'}</DiffLine>
                <DiffLine sign="-">{"  baseURL: 'https://api.openai.com/v1',"}</DiffLine>
                <DiffLine sign="-">{'  apiKey: process.env.OPENAI_API_KEY,'}</DiffLine>
                <DiffLine sign="+">{"  baseURL: 'https://temir.acme.dev/p/openai',"}</DiffLine>
                <DiffLine sign="+">{'  apiKey: process.env.TEMIR_AGENT_KEY,'}</DiffLine>
                <DiffLine sign=" ">{'});'}</DiffLine>
              </div>
            </div>
            <div className="overflow-hidden rounded-2xl border border-line bg-page font-mono text-[12.5px] leading-[1.75]">
              <div className="border-b border-line px-4 py-2.5 text-[12px] text-ink-3">
                response headers
              </div>
              <div className="px-4 py-3 text-ink-2">
                <div>
                  <span className="text-ink">temir-receipt-id:</span> rcpt_7Hq2mXc9VbN4tKpR2sLw8e
                </div>
                <div>
                  <span className="text-ink">temir-cost-usd:</span> 0.000881
                </div>
                <div>
                  <span className="text-ink">temir-budget-remaining-usd:</span> 1.587119
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Features */}
      <section className="mx-auto max-w-[1200px] px-5 py-24 sm:px-8">
        <SectionTitle
          eyebrow="What you get"
          title="A spending policy your agents cannot talk their way around."
        />
        <div className="mt-12 grid grid-cols-1 gap-px overflow-hidden rounded-2xl border border-line bg-line sm:grid-cols-2 lg:grid-cols-3">
          {FEATURES.map(({ icon: Icon, title, text }) => (
            <div key={title} className="bg-surface p-7">
              <span className="grid size-9 place-items-center rounded-xl bg-accent-wash text-accent-ink">
                <Icon className="size-4.5" />
              </span>
              <h3 className="mt-5 text-[16px] font-semibold tracking-[-0.01em]">{title}</h3>
              <p className="mt-2 text-[14.5px] leading-relaxed text-ink-2">{text}</p>
            </div>
          ))}
        </div>
      </section>

      {/* Temir models */}
      <section className="border-y border-line bg-surface">
        <div className="mx-auto grid max-w-[1200px] grid-cols-1 gap-12 px-5 py-24 sm:px-8 lg:grid-cols-[minmax(0,1fr)_minmax(0,560px)] lg:items-center">
          <div>
            <SectionTitle eyebrow="Temir models" title="No provider accounts? Use ours.">
              Text, image and video models on the same agent key, paid from prepaid credit at the
              provider’s list price plus 20%. Budgets, model lists and receipts work exactly as they
              do with your own keys.
            </SectionTitle>
            <div className="mt-8 flex flex-wrap gap-3">
              <Button
                size="lg"
                variant="primary"
                icon={<Sparkles className="size-4" />}
                onClick={() => navigate('/models')}
              >
                Models and prices
              </Button>
            </div>
          </div>
          <div className="space-y-5">
            {MODEL_GROUPS.map(({ label, names }) => (
              <div key={label}>
                <div className="mb-2 text-xs font-semibold tracking-[0.06em] text-ink-3 uppercase">
                  {label}
                </div>
                <div className="flex flex-wrap gap-2">
                  {names.map((name) => (
                    <span
                      key={name}
                      className="rounded-lg border border-line bg-page px-3 py-1.5 text-[13.5px] font-medium"
                    >
                      {name}
                    </span>
                  ))}
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Verify */}
      <section className="dark bg-[#0e0e0d] text-ink">
        <div className="mx-auto grid grid-cols-1 max-w-[1200px] gap-12 px-5 py-24 sm:px-8 lg:grid-cols-[minmax(0,1fr)_minmax(0,560px)] lg:items-center">
          <div>
            <Eyebrow>Don’t trust us</Eyebrow>
            <h2 className="text-[34px] leading-[1.1] font-semibold tracking-[-0.03em] text-white sm:text-[42px]">
              Verify it. Without asking anyone.
            </h2>
            <p className="mt-4 max-w-[520px] text-[17px] leading-relaxed text-[#b9b5aa]">
              Hand an export to an auditor, a customer or a court. They fetch your public key, run
              the open-source verifier, and see for themselves that no receipt was edited, dropped
              or reordered.
            </p>
            <div className="mt-8 flex flex-wrap gap-3">
              <Button
                size="lg"
                variant="primary"
                icon={<BadgeCheck className="size-4" />}
                onClick={() => navigate('/verify')}
              >
                Open the verifier
              </Button>
              <a
                href="https://github.com/aliuynk/temir/blob/main/docs/receipt-spec.md"
                target="_blank"
                rel="noreferrer"
              >
                <Button
                  size="lg"
                  variant="ghost"
                  className="!text-[#ece9e1] ring-1 ring-white/15 hover:!bg-white/10"
                >
                  Read the format
                </Button>
              </a>
            </div>
          </div>
          <div className="overflow-hidden rounded-2xl border border-white/10 bg-[#141311] font-mono text-[12.5px] leading-[1.8] text-[#d6d2c8]">
            <div className="flex items-center gap-2 border-b border-white/10 px-4 py-2.5 text-[12px] text-[#8f8b80]">
              <SquareTerminal className="size-3.5" /> terminal
            </div>
            <div className="overflow-x-auto px-4 py-4">
              <div className="whitespace-pre text-[#ece9e1]">
                <span className="text-[#8f8b80]">$ </span>npx temir-receipt export.jsonl \{'\n'}
                {'    '}--issuer https://temir.acme.dev --checkpoint cp.json
              </div>
              <div className="mt-3 whitespace-pre">
                <span className="text-[#53c556]">✓ verified</span>
                {'  1284 receipts\n'}
                <span className="text-[#7a766c]">
                  {'  issuer      https://temir.acme.dev\n'}
                  {'  keys        https://temir.acme.dev/.well-known/temir-keys.json\n'}
                  {'  seq         1 → 1284\n'}
                  {'  total cost  $41.27  (37 denied)\n'}
                  {'  checkpoint  matches'}
                </span>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Pricing */}
      <section id="pricing" className="mx-auto max-w-[1200px] px-5 py-24 sm:px-8">
        <SectionTitle eyebrow="Pricing" title="Pay for receipts, not seats.">
          Self-host it for free. Or let us run it and pay only for the calls your agents make.
        </SectionTitle>
        <Pricing />
        <p className="mt-6 text-[14px] text-ink-3">
          Temir models are paid separately, from prepaid credit at the provider’s list price plus
          20%.{' '}
          <Link href="/models" className="font-medium text-accent-ink hover:underline">
            See models and prices
          </Link>
        </p>
      </section>

      {/* FAQ */}
      <section className="border-t border-line bg-surface">
        <div className="mx-auto grid grid-cols-1 max-w-[1200px] gap-12 px-5 py-24 sm:px-8 lg:grid-cols-[360px_minmax(0,1fr)]">
          <SectionTitle eyebrow="Questions" title="The short answers." />
          <div className="divide-y divide-line border-y border-line">
            {FAQ.map(({ q, a }) => (
              <details key={q} className="group py-5">
                <summary className="flex cursor-pointer list-none items-center justify-between gap-6 text-[16px] font-medium [&::-webkit-details-marker]:hidden">
                  {q}
                  <ChevronDown className="size-4 shrink-0 text-ink-3 transition-transform group-open:rotate-180" />
                </summary>
                <p className="mt-3 max-w-[680px] text-[14.5px] leading-relaxed text-ink-2">{a}</p>
              </details>
            ))}
          </div>
        </div>
      </section>

      {/* CTA */}
      <section className="mx-auto max-w-[1200px] px-5 py-24 sm:px-8">
        <div className="relative overflow-hidden rounded-3xl bg-ink px-8 py-14 text-page sm:px-14">
          <div className="pointer-events-none absolute -right-20 -bottom-40 size-[460px] rounded-full bg-[radial-gradient(circle,rgba(255,90,31,0.35),transparent_65%)]" />
          <h2 className="relative max-w-[640px] text-[32px] leading-[1.1] font-semibold tracking-[-0.03em] sm:text-[40px]">
            Put a budget on your first agent in five minutes.
          </h2>
          <p className="relative mt-4 max-w-[520px] text-[16px] opacity-70">
            Create a workspace, add a provider, change one line. The first receipt shows up live.
          </p>
          <div className="relative mt-8 flex flex-wrap gap-3">
            <Button size="lg" variant="primary" onClick={() => navigate('/start')}>
              Start free
            </Button>
            <Button
              size="lg"
              variant="ghost"
              className="!text-page ring-1 ring-current/20 hover:!bg-white/10"
              onClick={() => navigate('/demo')}
            >
              Explore the demo
            </Button>
          </div>
        </div>
      </section>

      <PublicFooter />
    </div>
  );
}
