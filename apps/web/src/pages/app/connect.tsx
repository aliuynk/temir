import { AudioWaveform, CheckCircle2, KeyRound } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';

import { Code, CodeTabs, snippetsFor } from '../../components/code';
import {
  Badge,
  Button,
  Card,
  CardHeader,
  Field,
  Secret,
  Select,
  Spinner,
  cx,
} from '../../components/ui';
import { clock, usd } from '../../lib/format';
import { Link, useLocation } from '../../lib/router';
import { useAsync, useLive, useSource } from '../../lib/source';
import type { ReceiptRow } from '../../lib/types';
import { DecisionBadge } from './common';
import { KindIcon } from './providers';
import { PageHeader, useBase } from './shell';

function Step({
  n,
  title,
  children,
  done,
}: {
  n: number;
  title: string;
  children: React.ReactNode;
  done?: boolean;
}) {
  return (
    <div className="relative pl-10">
      <span
        className={cx(
          'num absolute top-0 left-0 grid size-7 place-items-center rounded-full border text-[13px] font-semibold',
          done ? 'border-good/30 bg-good-wash text-good-ink' : 'border-line bg-surface text-ink-2',
        )}
      >
        {done ? <CheckCircle2 className="size-4" /> : n}
      </span>
      <h3 className="pt-0.5 text-[15px] font-semibold tracking-[-0.01em]">{title}</h3>
      <div className="mt-3">{children}</div>
    </div>
  );
}

export function ConnectPage() {
  const base = useBase();
  const source = useSource();
  const { search } = useLocation();
  const overview = useAsync(() => source.overview(), [source]);
  const agents = (overview.data?.agents ?? []).filter((a) => a.status === 'active');
  const routes = overview.data?.routes ?? [];
  const [agentId, setAgentId] = useState(search.get('agent') ?? '');
  const [routeId, setRouteId] = useState(search.get('route') ?? '');
  const [newKey, setNewKey] = useState<{ agent: string; key: string } | null>(null);
  const [creatingKey, setCreatingKey] = useState(false);
  const [seen, setSeen] = useState<ReceiptRow | null>(null);

  useEffect(() => {
    if (!agentId && agents[0]) setAgentId(agents[0].id);
    if (!routeId && routes[0]) setRouteId(routes[0].id);
  }, [agents, routes, agentId, routeId]);

  const agent = agents.find((a) => a.id === agentId);
  const route = routes.find((r) => r.id === routeId);
  const key = newKey && newKey.agent === agentId ? newKey.key : undefined;
  const origin = source.mode === 'demo' ? 'https://temir.example.workers.dev' : source.issuer;

  useEffect(() => setSeen(null), [agentId, routeId]);
  useLive((row) => {
    if (row.agent_id === agentId && row.route === routeId) setSeen(row);
  });

  const snippets = useMemo(
    () => (route ? snippetsFor({ base: origin, route: route.id, kind: route.kind, key }) : []),
    [route, origin, key],
  );

  if (!overview.data) {
    return (
      <div className="grid h-60 place-items-center">
        <Spinner />
      </div>
    );
  }

  return (
    <>
      <PageHeader
        title="Connect an agent"
        subtitle="Change the base URL and the key. The rest of your code stays exactly as it is."
      />
      <div className="grid grid-cols-1 gap-6 xl:grid-cols-[minmax(0,1fr)_360px]">
        <Card className="space-y-8 p-6">
          <Step n={1} title="Pick the agent and the provider" done={!!agent && !!route}>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <Field label="Agent">
                <Select value={agentId} onChange={(e) => setAgentId(e.target.value)}>
                  {agents.length === 0 && <option value="">No active agents</option>}
                  {agents.map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.name}
                    </option>
                  ))}
                </Select>
              </Field>
              <Field label="Provider">
                <Select value={routeId} onChange={(e) => setRouteId(e.target.value)}>
                  {routes.length === 0 && <option value="">No providers</option>}
                  {routes.map((r) => (
                    <option key={r.id} value={r.id}>
                      {r.config.label || r.id}
                    </option>
                  ))}
                </Select>
              </Field>
            </div>
            {(agents.length === 0 || routes.length === 0) && (
              <p className="mt-3 text-[13px] text-ink-3">
                {agents.length === 0 ? (
                  <Link
                    className="font-medium text-accent-ink hover:underline"
                    href={`${base}/agents?new=1`}
                  >
                    Create an agent first
                  </Link>
                ) : (
                  <Link
                    className="font-medium text-accent-ink hover:underline"
                    href={`${base}/providers?new=1`}
                  >
                    Add a provider first
                  </Link>
                )}
                .
              </p>
            )}
            {agent && route && agent.policy.routes && !agent.policy.routes.includes(route.id) && (
              <p className="mt-3 text-[13px] text-warn-ink">
                {agent.name} is not allowed to use {route.config.label || route.id}. Calls will be
                blocked until you allow it on the{' '}
                <Link className="underline" href={`${base}/agents?open=${agent.id}`}>
                  agent’s policy
                </Link>
                .
              </p>
            )}
          </Step>

          <Step n={2} title="Give the agent its Temir key" done={!!key}>
            {key ? (
              <div className="space-y-2">
                <Secret value={key} />
                <p className="text-xs text-ink-3">
                  Shown once. It only works through Temir, only for {agent?.name}, and only within
                  its budget.
                </p>
              </div>
            ) : (
              <div className="flex flex-wrap items-center gap-3">
                <Button
                  icon={<KeyRound className="size-4" />}
                  loading={creatingKey}
                  disabled={!agent}
                  onClick={async () => {
                    if (!agent) return;
                    setCreatingKey(true);
                    try {
                      const created = await source.createKey(agent.id);
                      setNewKey({ agent: agent.id, key: created.key });
                    } finally {
                      setCreatingKey(false);
                    }
                  }}
                >
                  Create a key for {agent?.name ?? 'this agent'}
                </Button>
                <span className="text-xs text-ink-3">
                  {agent?.keys.length
                    ? `It already has ${agent.keys.length} key${agent.keys.length > 1 ? 's' : ''}; use one of those if you have it.`
                    : 'Keys are shown once.'}
                </span>
              </div>
            )}
          </Step>

          <Step n={3} title="Point your code at Temir" done={!!seen}>
            {route ? (
              <CodeTabs snippets={snippets} />
            ) : (
              <p className="text-[13px] text-ink-3">Choose a provider to see the snippet.</p>
            )}
          </Step>

          <Step n={4} title="Make a call" done={!!seen}>
            {seen ? (
              <div className="flex flex-wrap items-center gap-3 rounded-xl border border-good/25 bg-good-wash px-4 py-3 text-[13px] animate-rise">
                <CheckCircle2 className="size-4 text-good-ink" />
                <span className="font-medium text-good-ink">
                  Receipt signed at {clock(seen.ts)}
                </span>
                <DecisionBadge row={seen} />
                <span className="num text-ink-2">{usd(seen.usd_micros)}</span>
                <Link
                  href={`${base}/receipts?open=${seen.id}`}
                  className="ml-auto text-xs font-medium text-good-ink hover:underline"
                >
                  Open receipt →
                </Link>
              </div>
            ) : (
              <div className="flex items-center gap-3 rounded-xl border border-dashed border-line-strong px-4 py-3 text-[13px] text-ink-2">
                <span className="live-dot" />
                Listening for the first call from {agent?.name ?? 'the agent'} to{' '}
                {route?.config.label || route?.id || 'the provider'}…
              </div>
            )}
          </Step>
        </Card>

        <div className="space-y-4">
          <Card>
            <CardHeader title="What comes back" subtitle="Every response carries these headers." />
            <dl className="space-y-3 px-5 pb-5 text-[13px]">
              {[
                ['temir-receipt-id', 'The signed receipt for this call.'],
                ['temir-receipt-url', 'A public page anyone can verify.'],
                ['temir-cost-usd', 'What this call cost.'],
                ['temir-budget-remaining-usd', 'What is left of today’s budget.'],
              ].map(([name, text]) => (
                <div key={name}>
                  <dt className="font-mono text-[12px] font-medium">{name}</dt>
                  <dd className="text-ink-3">{text}</dd>
                </div>
              ))}
            </dl>
          </Card>
          <Card>
            <CardHeader
              title="When a limit is hit"
              subtitle="The call never reaches the provider."
            />
            <div className="space-y-3 px-5 pb-5">
              <div className="flex items-center gap-2 text-[13px]">
                <Badge tone="bad">402</Badge>
                <span className="text-ink-3">for LLM and HTTP routes</span>
              </div>
              <Code className="!text-[11.5px] [&_code]:whitespace-pre-wrap [&_code]:break-words">{`{
  "error": {
    "type": "temir_budget_exceeded",
    "message": "Temir blocked this call: budget reached for this agent.",
    "receipt_id": "rcpt_…",
    "receipt_url": "…"
  }
}`}</Code>
              <div className="flex items-start gap-2 text-[13px] text-ink-3">
                <KindIcon kind="mcp" className="mt-0.5 size-3.5 shrink-0" />
                <p>
                  MCP tools get a normal tool result with{' '}
                  <code className="font-mono text-[12px]">isError: true</code> and a sentence the
                  model can read, so the agent can explain itself instead of crashing.
                </p>
              </div>
            </div>
          </Card>
          <Card className="p-5">
            <div className="flex items-start gap-3">
              <AudioWaveform className="mt-0.5 size-4 shrink-0 text-accent" />
              <p className="text-[13px] text-ink-2">
                Streaming works as usual. Temir reads token usage from the stream as it passes and
                signs the receipt when the stream ends.
              </p>
            </div>
          </Card>
        </div>
      </div>
    </>
  );
}
