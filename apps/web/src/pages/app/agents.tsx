import { Archive, Bot, KeyRound, Pause, Plus, ShieldAlert, Trash2 } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';

import { Meter, seriesColors } from '../../components/charts';
import {
  Badge,
  Button,
  Callout,
  Card,
  Drawer,
  Empty,
  Field,
  Input,
  Secret,
  Segmented,
  Spinner,
  Switch,
  cx,
} from '../../components/ui';
import { ago, count, dollarsToMicros, microsToDollars, usd } from '../../lib/format';
import { MODEL_SALES } from '../../lib/features';
import { navigate, useLocation } from '../../lib/router';
import { useAsync, useSource } from '../../lib/source';
import {
  MANAGED_ROUTE,
  type AgentPolicy,
  type AgentSummary,
  type RouteSummary,
} from '../../lib/types';
import { ReceiptDrawer, ReceiptsTable } from './common';
import { PageHeader, useBase } from './shell';

export function AgentsPage() {
  const base = useBase();
  const source = useSource();
  const { search } = useLocation();
  const overview = useAsync(() => source.overview(), [source]);
  const agents = overview.data?.agents ?? [];
  const routes = overview.data?.routes ?? [];
  const colors = useMemo(() => seriesColors(agents.map((a) => a.id)), [agents]);
  const openId = search.get('open');
  const creating = search.get('new') === '1';
  const open = agents.find((a) => a.id === openId) ?? null;

  const close = () => navigate(`${base}/agents`, { replace: true });

  return (
    <>
      <PageHeader
        title="Agents"
        subtitle="Each agent gets its own key, budget and tool allowlist."
        actions={
          <Button
            variant="primary"
            icon={<Plus className="size-4" />}
            onClick={() => navigate(`${base}/agents?new=1`)}
          >
            New agent
          </Button>
        }
      />
      {!overview.data ? (
        <div className="grid h-60 place-items-center">
          <Spinner />
        </div>
      ) : agents.length === 0 ? (
        <Card>
          <Empty
            icon={<Bot className="size-5" />}
            title="No agents yet"
            action={
              <Button variant="primary" onClick={() => navigate(`${base}/agents?new=1`)}>
                Create an agent
              </Button>
            }
          >
            An agent is anything that spends money through Temir: a support bot, a coding agent, a
            nightly job.
          </Empty>
        </Card>
      ) : (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
          {agents.map((agent) => (
            <AgentCard
              key={agent.id}
              agent={agent}
              color={colors[agent.id]!}
              onOpen={() => navigate(`${base}/agents?open=${agent.id}`)}
            />
          ))}
        </div>
      )}
      {(open || creating) && (
        <AgentDrawer
          key={open?.id ?? 'new'}
          agent={open}
          routes={routes}
          color={open ? colors[open.id]! : 'var(--s1)'}
          onClose={close}
          onSaved={(id) => {
            overview.reload();
            if (id) navigate(`${base}/agents?open=${id}`, { replace: true });
          }}
        />
      )}
    </>
  );
}

function AgentCard({
  agent,
  color,
  onOpen,
}: {
  agent: AgentSummary;
  color: string;
  onOpen: () => void;
}) {
  const limit = agent.policy.daily_usd_micros;
  const openTools = agent.policy.tools === null;
  return (
    <button
      onClick={onOpen}
      className="group rounded-2xl border border-line bg-surface p-5 text-left transition-[border,box-shadow] hover:border-line-strong hover:shadow-[0_8px_24px_-12px_rgba(0,0,0,0.18)]"
    >
      <div className="flex items-start justify-between gap-3">
        <div className="flex min-w-0 items-center gap-3">
          <span
            className="grid size-9 shrink-0 place-items-center rounded-xl"
            style={{ background: `color-mix(in oklab, ${color} 14%, transparent)` }}
          >
            <Bot className="size-4.5" style={{ color }} />
          </span>
          <div className="min-w-0">
            <div className="truncate font-semibold">{agent.name}</div>
            <div className="truncate text-xs text-ink-3">
              {agent.description || 'No description'}
            </div>
          </div>
        </div>
        {agent.status === 'paused' ? (
          <Badge icon={<Pause className="size-3" />}>Paused</Badge>
        ) : (
          <Badge tone="good">Active</Badge>
        )}
      </div>
      <div className="mt-5">
        <div className="num flex items-baseline justify-between text-sm">
          <span className="font-semibold">{usd(agent.today_usd_micros)}</span>
          <span className="text-xs text-ink-3">
            {limit !== null ? `of ${usd(limit)} today` : 'no daily limit'}
          </span>
        </div>
        <Meter className="mt-2" value={agent.today_usd_micros} limit={limit} />
      </div>
      <div className="mt-4 grid grid-cols-3 gap-2 border-t border-line pt-4 text-xs">
        <div>
          <div className="text-ink-3">Calls</div>
          <div className="num mt-0.5 font-medium">{count(agent.today_calls)}</div>
        </div>
        <div>
          <div className="text-ink-3">Blocked</div>
          <div className={cx('num mt-0.5 font-medium', agent.today_denied > 0 && 'text-bad-ink')}>
            {count(agent.today_denied)}
          </div>
        </div>
        <div>
          <div className="text-ink-3">Month</div>
          <div className="num mt-0.5 font-medium">
            {usd(agent.month_usd_micros, { compact: true })}
          </div>
        </div>
      </div>
      <div className="mt-4 flex flex-wrap gap-1.5">
        {openTools ? (
          <Badge tone="warn" icon={<ShieldAlert className="size-3" />}>
            All tools allowed
          </Badge>
        ) : (
          <Badge>{agent.policy.tools!.length} tool rules</Badge>
        )}
        <Badge>
          {agent.policy.routes === null
            ? 'All providers'
            : `${agent.policy.routes.length} provider${agent.policy.routes.length === 1 ? '' : 's'}`}
        </Badge>
        {agent.policy.per_call_usd_micros !== null && (
          <Badge>Cap {usd(agent.policy.per_call_usd_micros)}/call</Badge>
        )}
        {agent.policy.hard_limit && <Badge>Hard limit</Badge>}
      </div>
    </button>
  );
}

function money(value: string): number | null | 'invalid' {
  const micros = dollarsToMicros(value);
  if (micros === null) return null;
  return Number.isNaN(micros) ? 'invalid' : micros;
}

function AgentDrawer({
  agent,
  routes,
  color,
  onClose,
  onSaved,
}: {
  agent: AgentSummary | null;
  routes: RouteSummary[];
  color: string;
  onClose: () => void;
  onSaved: (id?: string) => void;
}) {
  const source = useSource();
  const [tab, setTab] = useState<'policy' | 'keys' | 'activity'>('policy');
  const [name, setName] = useState(agent?.name ?? '');
  const [description, setDescription] = useState(agent?.description ?? '');
  const [daily, setDaily] = useState(agent ? microsToDollars(agent.policy.daily_usd_micros) : '5');
  const [monthly, setMonthly] = useState(
    agent ? microsToDollars(agent.policy.monthly_usd_micros) : '',
  );
  const [perCall, setPerCall] = useState(
    agent ? microsToDollars(agent.policy.per_call_usd_micros) : '',
  );
  const [hardLimit, setHardLimit] = useState(agent ? agent.policy.hard_limit === true : true);
  const [allRoutes, setAllRoutes] = useState(agent ? agent.policy.routes === null : true);
  const [allowedRoutes, setAllowedRoutes] = useState<string[]>(agent?.policy.routes ?? []);
  const [allTools, setAllTools] = useState(agent ? agent.policy.tools === null : false);
  const [tools, setTools] = useState((agent?.policy.tools ?? []).join('\n'));
  const [allModels, setAllModels] = useState(!agent?.policy.models);
  const [models, setModels] = useState((agent?.policy.models ?? []).join('\n'));
  const [paused, setPaused] = useState(agent?.status === 'paused');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [newKey, setNewKey] = useState<string | null>(null);

  const mcpRoutes = routes.filter((r) => r.kind === 'mcp');

  const save = async () => {
    setError(null);
    const d = money(daily);
    const m = money(monthly);
    const c = money(perCall);
    if (d === 'invalid' || m === 'invalid' || c === 'invalid')
      return setError('Budgets must be dollar amounts, like 5 or 0.50.');
    const policy: AgentPolicy = {
      daily_usd_micros: d,
      monthly_usd_micros: m,
      per_call_usd_micros: c,
      hard_limit: hardLimit,
      routes: allRoutes ? null : allowedRoutes,
      tools: allTools
        ? null
        : tools
            .split(/[\n,]/)
            .map((t) => t.trim())
            .filter(Boolean),
      models: allModels
        ? null
        : models
            .split(/[\n,]/)
            .map((t) => t.trim())
            .filter(Boolean),
    };
    setSaving(true);
    try {
      if (agent) {
        await source.updateAgent(agent.id, {
          name,
          description,
          status: paused ? 'paused' : 'active',
          policy,
        });
        onSaved();
      } else {
        const created = await source.createAgent({ name, description, policy });
        setNewKey(created.key.key);
        onSaved(created.agent.id);
      }
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <Drawer
      open
      onClose={onClose}
      width={600}
      title={
        <span className="flex items-center gap-2.5">
          <span className="size-2.5 rounded-full" style={{ background: color }} />
          {agent ? agent.name : 'New agent'}
        </span>
      }
      subtitle={
        agent
          ? `Created ${ago(agent.created_at)} · ${agent.id}`
          : 'Set a budget now; you can change everything later.'
      }
      footer={
        tab === 'policy' && (
          <>
            {agent && (
              <Button
                variant="danger"
                className="mr-auto"
                icon={<Archive className="size-3.5" />}
                size="sm"
                onClick={async () => {
                  if (
                    !confirm(
                      `Archive ${agent.name}? Its keys stop working immediately. Receipts are kept.`,
                    )
                  )
                    return;
                  await source.archiveAgent(agent.id);
                  onSaved();
                  onClose();
                }}
              >
                Archive
              </Button>
            )}
            <Button variant="ghost" onClick={onClose}>
              Cancel
            </Button>
            <Button variant="primary" loading={saving} onClick={() => void save()}>
              {agent ? 'Save changes' : 'Create agent'}
            </Button>
          </>
        )
      }
    >
      {agent && (
        <div className="border-b border-line px-6 py-3">
          <Segmented
            value={tab}
            onChange={setTab}
            options={[
              { value: 'policy', label: 'Policy' },
              { value: 'keys', label: `Keys (${agent.keys.length})` },
              { value: 'activity', label: 'Activity' },
            ]}
          />
        </div>
      )}
      {newKey && (
        <div className="space-y-2 border-b border-line bg-accent-wash/40 px-6 py-5">
          <p className="text-sm font-semibold">Agent key — copy it now</p>
          <p className="text-[13px] text-ink-2">
            This is the only time the full key is shown. Use it as the API key in your agent&apos;s
            SDK.
          </p>
          <Secret value={newKey} />
        </div>
      )}

      {tab === 'policy' && (
        <div className="space-y-7 px-6 py-6">
          <section className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <Field label="Name" hint="Letters, digits, dashes. Shown on receipts.">
              <Input
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="support-bot"
                autoFocus={!agent}
              />
            </Field>
            <Field label="Description">
              <Input
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="What does it do?"
              />
            </Field>
          </section>

          <section>
            <h4 className="text-sm font-semibold">Budget</h4>
            <p className="mt-0.5 text-[13px] text-ink-3">
              Calls that would cross a limit are refused before they reach the provider. Leave a
              field empty for no limit.
            </p>
            <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-3">
              <Field label="Per day">
                <Input
                  prefix="$"
                  value={daily}
                  onChange={(e) => setDaily(e.target.value)}
                  inputMode="decimal"
                  placeholder="none"
                />
              </Field>
              <Field label="Per month">
                <Input
                  prefix="$"
                  value={monthly}
                  onChange={(e) => setMonthly(e.target.value)}
                  inputMode="decimal"
                  placeholder="none"
                />
              </Field>
              <Field label="Per call cap">
                <Input
                  prefix="$"
                  value={perCall}
                  onChange={(e) => setPerCall(e.target.value)}
                  inputMode="decimal"
                  placeholder="none"
                />
              </Field>
            </div>
            <div className="mt-4 flex items-start justify-between gap-4 border-t border-line pt-4">
              <div>
                <h5 className="text-[13px] font-semibold">Hard limit</h5>
                <p className="mt-0.5 text-xs leading-relaxed text-ink-3">
                  {hardLimit
                    ? 'No limit can be crossed, not even by the last call of the day. Each call holds the most it can cost; when a request sets no max_tokens, Temir sets the most the budget pays for. Models Temir has no price for are refused.'
                    : 'Soft: a call is checked against the least it will cost, so the call that reaches a limit can overshoot by its own output. The per-call cap still counts max_tokens when the request sets it.'}
                </p>
              </div>
              <Switch checked={hardLimit} onChange={setHardLimit} label="Hard limit" />
            </div>
          </section>

          <section>
            <div className="flex items-center justify-between">
              <div>
                <h4 className="text-sm font-semibold">Providers</h4>
                <p className="mt-0.5 text-[13px] text-ink-3">
                  Which provider routes this agent may call.
                </p>
              </div>
              <label className="flex items-center gap-2 text-[13px] text-ink-2">
                All{' '}
                <Switch checked={allRoutes} onChange={setAllRoutes} label="Allow all providers" />
              </label>
            </div>
            {!allRoutes && (
              <div className="mt-3 flex flex-wrap gap-2">
                {[...routes.map((r) => r.id), ...(MODEL_SALES ? [MANAGED_ROUTE] : [])].map((id) => {
                  const on = allowedRoutes.includes(id);
                  return (
                    <button
                      key={id}
                      title={
                        id === MANAGED_ROUTE ? 'Models Temir sells, paid from credit' : undefined
                      }
                      onClick={() =>
                        setAllowedRoutes(
                          on ? allowedRoutes.filter((x) => x !== id) : [...allowedRoutes, id],
                        )
                      }
                      className={cx(
                        'h-8 rounded-lg border px-3 font-mono text-[12.5px] transition-colors',
                        on
                          ? 'border-ink bg-ink text-page'
                          : 'border-line bg-surface text-ink-2 hover:border-line-strong',
                      )}
                    >
                      {id}
                    </button>
                  );
                })}
              </div>
            )}
          </section>

          {MODEL_SALES && (
            <section>
              <div className="flex items-center justify-between">
                <div>
                  <h4 className="text-sm font-semibold">Temir models</h4>
                  <p className="mt-0.5 text-[13px] text-ink-3">
                    Which of the models Temir sells this agent may use, paid from credit.
                  </p>
                </div>
                <label className="flex items-center gap-2 text-[13px] text-ink-2">
                  All{' '}
                  <Switch checked={allModels} onChange={setAllModels} label="Allow all models" />
                </label>
              </div>
              {!allModels && (
                <div className="mt-3">
                  <textarea
                    value={models}
                    onChange={(e) => setModels(e.target.value)}
                    rows={3}
                    spellCheck={false}
                    placeholder={'anthropic/claude-haiku-5.5\nblack-forest-labs/*'}
                    className="w-full rounded-[10px] border border-line bg-surface p-3 font-mono text-[12.5px] leading-relaxed text-ink outline-none placeholder:text-ink-3 focus:border-accent focus:ring-3 focus:ring-accent/15"
                  />
                  <p className="mt-1.5 text-xs text-ink-3">
                    Model ids from the Models page, one per line, with{' '}
                    <span className="font-mono">*</span> as a wildcard. An empty list blocks every
                    Temir model.
                  </p>
                </div>
              )}
            </section>
          )}

          <section>
            <div className="flex items-center justify-between">
              <div>
                <h4 className="text-sm font-semibold">MCP tools</h4>
                <p className="mt-0.5 text-[13px] text-ink-3">
                  The agent only sees and can only call tools that match. One rule per line.
                </p>
              </div>
              <label className="flex items-center gap-2 text-[13px] text-ink-2">
                All <Switch checked={allTools} onChange={setAllTools} label="Allow all tools" />
              </label>
            </div>
            {allTools ? (
              <div className="mt-3">
                <Callout tone="warn" icon={<ShieldAlert className="size-4" />}>
                  Every tool on every MCP server is callable, including destructive ones. Allow
                  specific tools for agents that act on real systems.
                </Callout>
              </div>
            ) : (
              <div className="mt-3">
                <textarea
                  value={tools}
                  onChange={(e) => setTools(e.target.value)}
                  rows={5}
                  spellCheck={false}
                  placeholder={
                    mcpRoutes.length
                      ? `${mcpRoutes[0]!.id}:get_*\n${mcpRoutes[0]!.id}:list_*`
                      : 'github:get_*\nstripe:create_refund'
                  }
                  className="w-full rounded-[10px] border border-line bg-surface p-3 font-mono text-[12.5px] leading-relaxed text-ink outline-none placeholder:text-ink-3 focus:border-accent focus:ring-3 focus:ring-accent/15"
                />
                <p className="mt-1.5 text-xs text-ink-3">
                  Format <span className="font-mono">provider:tool</span>, with{' '}
                  <span className="font-mono">*</span> as a wildcard. An empty list blocks every
                  tool.
                </p>
              </div>
            )}
          </section>

          {agent && (
            <section className="flex items-center justify-between rounded-xl border border-line bg-surface-2 px-4 py-3">
              <div>
                <h4 className="text-sm font-semibold">Pause agent</h4>
                <p className="text-[13px] text-ink-3">
                  Refuse every call at once. Useful when an agent loops.
                </p>
              </div>
              <Switch checked={paused} onChange={setPaused} label="Pause agent" />
            </section>
          )}
          {error && <Callout tone="bad">{error}</Callout>}
        </div>
      )}

      {tab === 'keys' && agent && <KeysTab agent={agent} onChanged={() => onSaved()} />}
      {tab === 'activity' && agent && <ActivityTab agentId={agent.id} color={color} />}
    </Drawer>
  );
}

function KeysTab({ agent, onChanged }: { agent: AgentSummary; onChanged: () => void }) {
  const source = useSource();
  const [fresh, setFresh] = useState<string | null>(null);
  const [keys, setKeys] = useState(agent.keys);
  useEffect(() => setKeys(agent.keys), [agent.keys]);
  return (
    <div className="space-y-5 px-6 py-6">
      <p className="text-[13px] text-ink-2">
        Agents authenticate with a Temir key instead of a provider key. Temir adds the
        provider&apos;s credentials at the edge, so a leaked agent key cannot be used anywhere else
        and can be revoked here.
      </p>
      {fresh && <Secret value={fresh} />}
      <Card className="divide-y divide-line">
        {keys.map((key) => (
          <div key={key.id} className="flex items-center gap-3 px-4 py-3">
            <KeyRound className="size-4 text-ink-3" />
            <div className="min-w-0 flex-1">
              <div className="font-mono text-[13px]">{key.hint}</div>
              <div className="text-xs text-ink-3">
                Created {ago(key.created_at)} ·{' '}
                {key.last_used_at ? `last used ${ago(key.last_used_at)}` : 'never used'}
              </div>
            </div>
            <Button
              size="sm"
              variant="danger"
              icon={<Trash2 className="size-3.5" />}
              onClick={async () => {
                if (!confirm('Revoke this key? Calls using it fail immediately.')) return;
                await source.revokeKey(key.id);
                setKeys((k) => k.filter((x) => x.id !== key.id));
                onChanged();
              }}
            >
              Revoke
            </Button>
          </div>
        ))}
        {keys.length === 0 && (
          <p className="px-4 py-6 text-center text-[13px] text-ink-3">No active keys.</p>
        )}
      </Card>
      <Button
        icon={<Plus className="size-4" />}
        onClick={async () => {
          const key = await source.createKey(agent.id);
          setFresh(key.key);
          setKeys((k) => [
            ...k,
            { id: key.id, hint: key.hint, created_at: Date.now(), last_used_at: null },
          ]);
          onChanged();
        }}
      >
        Create key
      </Button>
    </div>
  );
}

function ActivityTab({ agentId, color }: { agentId: string; color: string }) {
  const source = useSource();
  const [openId, setOpenId] = useState<string | null>(null);
  const { data } = useAsync(
    () => source.receipts({ agent: agentId, limit: 30 }),
    [source, agentId],
  );
  if (!data) return <Spinner className="m-10" />;
  if (!data.rows.length)
    return <Empty title="No calls yet">Receipts for this agent appear here.</Empty>;
  return (
    <>
      <ReceiptsTable rows={data.rows} colors={{ [agentId]: color }} onOpen={setOpenId} compact />
      <ReceiptDrawer id={openId} onClose={() => setOpenId(null)} />
    </>
  );
}
