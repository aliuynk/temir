import { ArrowRight, Check, CheckCircle2, ShieldAlert } from 'lucide-react';
import { useEffect, useMemo, useState, type ReactNode } from 'react';

import { Logo } from '../components/brand';
import { Embers } from '../components/embers';
import { CodeTabs, snippetsFor } from '../components/code';
import { Button, Callout, CopyButton, Field, Input, Secret, cx } from '../components/ui';
import { ApiError, ApiSource, createWorkspace, storeAdminKey } from '../lib/api';
import { clock, dollarsToMicros, usd } from '../lib/format';
import { Link, navigate } from '../lib/router';
import type { ReceiptRow, RouteKind } from '../lib/types';
import { KindIcon } from './app/providers';

const STEPS = ['Workspace', 'Admin key', 'Provider', 'Agent', 'First call'];

const QUICK_PROVIDERS: {
  id: string;
  label: string;
  kind: RouteKind;
  base_url: string;
  placeholder: string;
}[] = [
  {
    id: 'openai',
    label: 'OpenAI',
    kind: 'openai',
    base_url: 'https://api.openai.com/v1',
    placeholder: 'sk-proj-…',
  },
  {
    id: 'anthropic',
    label: 'Anthropic',
    kind: 'anthropic',
    base_url: 'https://api.anthropic.com',
    placeholder: 'sk-ant-…',
  },
  {
    id: 'openrouter',
    label: 'OpenRouter',
    kind: 'openai',
    base_url: 'https://openrouter.ai/api/v1',
    placeholder: 'sk-or-…',
  },
];

function Panel({
  title,
  subtitle,
  children,
}: {
  title: string;
  subtitle: ReactNode;
  children: ReactNode;
}) {
  return (
    <div className="animate-rise">
      <h1 className="text-[34px] leading-[1.08] font-semibold tracking-[-0.04em]">{title}</h1>
      <p className="mt-2 text-[15px] leading-relaxed text-ink-2">{subtitle}</p>
      <div className="mt-8">{children}</div>
    </div>
  );
}

export function StartPage() {
  const [step, setStep] = useState(0);
  const [name, setName] = useState('');
  const [adminKey, setAdminKey] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const [provider, setProvider] = useState(QUICK_PROVIDERS[0]!);
  const [providerKey, setProviderKey] = useState('');
  const [routeId, setRouteId] = useState<string | null>(null);
  const [routeKind, setRouteKind] = useState<RouteKind>('openai');
  const [agentName, setAgentName] = useState('my-agent');
  const [budget, setBudget] = useState('5');
  const [agentKey, setAgentKey] = useState<string | null>(null);
  const [first, setFirst] = useState<ReceiptRow | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const source = useMemo(() => (adminKey ? new ApiSource(adminKey) : null), [adminKey]);

  useEffect(() => {
    if (!source || step !== 4) return;
    return source.subscribe((row) => setFirst((current) => current ?? row));
  }, [source, step]);

  const attempt = async (fn: () => Promise<void>) => {
    setBusy(true);
    setError(null);
    try {
      await fn();
    } catch (e) {
      setError(
        e instanceof ApiError && e.status === 403
          ? 'Sign-up is closed on this Temir instance. Ask whoever runs it for an admin key.'
          : (e as Error).message,
      );
    } finally {
      setBusy(false);
    }
  };

  const createWs = () =>
    attempt(async () => {
      const created = await createWorkspace(name.trim() || 'My workspace');
      setAdminKey(created.admin_key);
      setStep(1);
    });

  const addProvider = () =>
    attempt(async () => {
      if (!source) return;
      const route = await source.createRoute({
        id: provider.id,
        kind: provider.kind,
        base_url: provider.base_url,
        secret: providerKey.trim(),
        config: { label: provider.label },
      });
      setRouteId(route.id);
      setRouteKind(route.kind);
      setStep(3);
    });

  const createAgent = () =>
    attempt(async () => {
      if (!source) return;
      const micros = dollarsToMicros(budget);
      if (micros !== null && Number.isNaN(micros))
        throw new Error('Budget must be a dollar amount.');
      const created = await source.createAgent({
        name: agentName.trim() || 'my-agent',
        policy: { daily_usd_micros: micros },
      });
      setAgentKey(created.key.key);
      setStep(4);
    });

  return (
    <div className="grid grid-cols-1 min-h-dvh bg-page lg:grid-cols-[400px_minmax(0,1fr)]">
      <aside
        data-nav="dark"
        className="grain relative hidden overflow-hidden bg-iron p-10 text-white lg:flex lg:flex-col"
      >
        <Embers heat={0.12} density={0.5} />
        <div
          aria-hidden
          className="pointer-events-none absolute -bottom-40 left-1/2 size-[520px] -translate-x-1/2 rounded-full bg-[radial-gradient(closest-side,rgb(255_96_32/0.35),transparent)]"
        />
        <Link href="/" className="relative">
          <Logo tone="light" />
        </Link>
        <h2 className="display relative mt-14 text-[38px] text-white">
          Five minutes
          <br />
          <span className="serif text-[1.08em] text-white/55">to your first limit.</span>
        </h2>
        <ol className="relative mt-10 space-y-1">
          {STEPS.map((label, i) => (
            <li
              key={label}
              className={cx(
                'flex items-center gap-3 rounded-2xl px-3 py-2.5 text-[14px] transition-colors duration-500',
                i === step
                  ? 'bg-white/[0.07] text-white ring-1 ring-white/[0.08]'
                  : i < step
                    ? 'text-white/60'
                    : 'text-white/30',
              )}
            >
              <span
                className={cx(
                  'num grid size-6 place-items-center rounded-full text-[12px] font-semibold',
                  i < step
                    ? 'bg-good/20 text-[#53c556]'
                    : i === step
                      ? 'bg-accent text-white'
                      : 'border border-white/10',
                )}
              >
                {i < step ? <Check className="size-3.5" /> : i + 1}
              </span>
              {label}
            </li>
          ))}
        </ol>
        <p className="relative mt-auto text-[13px] leading-relaxed text-white/45">
          Five minutes, start to finish. Your provider keys are encrypted before they are stored,
          and your agents never see them.
        </p>
      </aside>

      <main className="flex flex-col px-5 py-8 sm:px-10 lg:py-16">
        <div className="mb-10 flex items-center justify-between lg:hidden">
          <Link href="/">
            <Logo />
          </Link>
          <span className="text-[13px] text-ink-3">
            Step {step + 1} of {STEPS.length}
          </span>
        </div>
        <div className="mx-auto w-full max-w-[560px]">
          {step === 0 && (
            <Panel
              title="Create your workspace"
              subtitle="A workspace holds your agents, their budgets and every receipt they produce."
            >
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  void createWs();
                }}
                className="space-y-5"
              >
                <Field
                  label="Workspace name"
                  hint="Your company or project. You can change it later."
                >
                  <Input
                    autoFocus
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="Acme Support"
                  />
                </Field>
                <Button type="submit" variant="primary" size="lg" loading={busy} className="w-full">
                  Create workspace <ArrowRight className="size-4" />
                </Button>
                <p className="text-center text-[13px] text-ink-3">
                  Already have one?{' '}
                  <Link href="/signin" className="font-medium text-ink-2 hover:text-ink">
                    Sign in with your admin key
                  </Link>
                </p>
              </form>
            </Panel>
          )}
          {step === 0 && <AgentSetup />}

          {step === 1 && adminKey && (
            <Panel
              title="Save your admin key"
              subtitle="It is the only way into this workspace. Temir stores a hash of it, so it cannot be shown again or recovered."
            >
              <div className="space-y-4">
                <Secret value={adminKey} />
                <Callout tone="warn" icon={<ShieldAlert className="size-4" />}>
                  Keep it in your password manager. Do not give it to an agent: agents get their
                  own, limited keys in a moment.
                </Callout>
              </div>
              <label className="mt-6 flex cursor-pointer items-center gap-3 text-[14px]">
                <input
                  type="checkbox"
                  checked={saved}
                  onChange={(e) => setSaved(e.target.checked)}
                  className="size-4 accent-[var(--accent)]"
                />
                I saved it somewhere safe
              </label>
              <Button
                variant="primary"
                size="lg"
                className="mt-6 w-full"
                disabled={!saved}
                onClick={() => {
                  storeAdminKey(adminKey);
                  setStep(2);
                }}
              >
                Continue <ArrowRight className="size-4" />
              </Button>
            </Panel>
          )}

          {step === 2 && (
            <Panel
              title="Add a provider"
              subtitle="The API your agent pays for. You can add MCP servers and other APIs from the dashboard later."
            >
              <div className="grid grid-cols-3 gap-2">
                {QUICK_PROVIDERS.map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => setProvider(p)}
                    className={cx(
                      'flex flex-col items-start gap-2 rounded-xl border p-3 text-left transition-colors',
                      provider.id === p.id
                        ? 'border-accent bg-accent-wash ring-3 ring-accent/10'
                        : 'border-line bg-surface hover:border-line-strong',
                    )}
                  >
                    <KindIcon
                      kind={p.kind}
                      className={cx(
                        'size-4',
                        provider.id === p.id ? 'text-accent-ink' : 'text-ink-3',
                      )}
                    />
                    <span className="text-[14px] font-semibold">{p.label}</span>
                  </button>
                ))}
              </div>
              <form
                className="mt-5 space-y-5"
                onSubmit={(e) => {
                  e.preventDefault();
                  void addProvider();
                }}
              >
                <Field
                  label={`${provider.label} API key`}
                  hint="Encrypted with AES-GCM. Only Temir uses it, when it forwards your agent’s calls."
                >
                  <Input
                    type="password"
                    autoComplete="off"
                    value={providerKey}
                    onChange={(e) => setProviderKey(e.target.value)}
                    placeholder={provider.placeholder}
                  />
                </Field>
                <div className="flex gap-2">
                  <Button
                    type="submit"
                    variant="primary"
                    size="lg"
                    loading={busy}
                    disabled={!providerKey.trim()}
                    className="flex-1"
                  >
                    Add {provider.label} <ArrowRight className="size-4" />
                  </Button>
                  <Button
                    type="button"
                    size="lg"
                    variant="ghost"
                    onClick={() => navigate('/app/providers?new=1')}
                  >
                    Something else
                  </Button>
                </div>
              </form>
            </Panel>
          )}

          {step === 3 && (
            <Panel
              title="Create your first agent"
              subtitle="Each agent gets its own key and its own budget. Calls past the budget are blocked before they reach the provider."
            >
              <form
                className="space-y-5"
                onSubmit={(e) => {
                  e.preventDefault();
                  void createAgent();
                }}
              >
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-[1fr_180px]">
                  <Field label="Agent name">
                    <Input value={agentName} onChange={(e) => setAgentName(e.target.value)} />
                  </Field>
                  <Field label="Daily budget">
                    <Input prefix="$" value={budget} onChange={(e) => setBudget(e.target.value)} />
                  </Field>
                </div>
                <Button type="submit" variant="primary" size="lg" loading={busy} className="w-full">
                  Create agent <ArrowRight className="size-4" />
                </Button>
              </form>
            </Panel>
          )}

          {step === 4 && agentKey && (
            <Panel
              title="Make the first call"
              subtitle="Point your code at Temir with the agent key. The receipt shows up here the moment it is signed."
            >
              <div className="space-y-4">
                <Secret value={agentKey} />
                <CodeTabs
                  snippets={snippetsFor({
                    base: window.location.origin,
                    route: routeId ?? 'openai',
                    kind: routeKind,
                    key: agentKey,
                  })}
                />
                {first ? (
                  <div className="flex flex-wrap items-center gap-3 rounded-xl border border-good/25 bg-good-wash px-4 py-3 text-[14px] text-good-ink animate-rise">
                    <CheckCircle2 className="size-5" />
                    <span className="font-medium">
                      First receipt signed at {clock(first.ts)}:{' '}
                      {first.decision === 'deny' ? 'blocked' : usd(first.usd_micros)}
                    </span>
                  </div>
                ) : (
                  <div className="flex items-center gap-3 rounded-xl border border-dashed border-line-strong px-4 py-3 text-[14px] text-ink-2">
                    <span className="live-dot" /> Waiting for the first call…
                  </div>
                )}
                <Button
                  variant={first ? 'primary' : 'secondary'}
                  size="lg"
                  className="w-full"
                  onClick={() => navigate(first ? `/app/receipts?open=${first.id}` : '/app')}
                >
                  {first ? 'Open the receipt' : 'Go to the dashboard'}{' '}
                  <ArrowRight className="size-4" />
                </Button>
              </div>
            </Panel>
          )}

          {error && (
            <p className="mt-5 rounded-lg bg-bad-wash px-3 py-2 text-[13px] text-bad-ink">
              {error}
            </p>
          )}
        </div>
      </main>
    </div>
  );
}

const SETUP_ONE_LINER =
  'Read https://temir.ai/setup.md and set Temir up for this project. I agree to you creating a Temir workspace for me.';

/**
 * The same setup, done by the person's coding agent: the prompt is the published setup page, so
 * the page and what is copied never drift apart.
 */
function AgentSetup() {
  const [prompt, setPrompt] = useState(SETUP_ONE_LINER);
  useEffect(() => {
    let live = true;
    fetch('/setup.md')
      .then((res) => (res.ok ? res.text() : null))
      .then((text) => {
        if (live && text?.startsWith('# ')) setPrompt(text);
      })
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, []);
  return (
    <section className="mt-10 border-t border-line pt-6">
      <h3 className="text-[15px] font-semibold">Or let your coding agent do it</h3>
      <p className="mt-1 text-[14px] leading-relaxed text-ink-2">
        Working in Claude Code, Cursor or Codex? Paste this prompt into it. It finds the AI calls in
        your project, creates the workspace, adds your provider keys from your environment, gives
        each agent or client a hard budget, and points your code at Temir.
      </p>
      <div className="mt-4 flex flex-wrap items-center gap-3">
        <CopyButton value={prompt} label="Copy setup prompt" />
        <a
          href="/setup.md"
          target="_blank"
          rel="noreferrer"
          className="text-[13px] font-medium text-ink-2 hover:text-ink"
        >
          Read it first
        </a>
      </div>
    </section>
  );
}
