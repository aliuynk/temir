import { ArrowRight, Globe, KeyRound, Plug, Plus, Sparkles, Trash2, Waypoints } from 'lucide-react';
import { useMemo, useState, type ReactNode } from 'react';

import { Badge, Button, Card, Empty, Field, Input, Modal, Spinner, cx } from '../../components/ui';
import { count, dollarsToMicros, microsToDollars, usd } from '../../lib/format';
import { navigate, useLocation } from '../../lib/router';
import { useAsync, useSource } from '../../lib/source';
import type { RouteInput, RouteKind, RouteSummary } from '../../lib/types';
import { PageHeader, useBase } from './shell';

interface Preset {
  key: string;
  label: string;
  kind: RouteKind;
  id: string;
  base_url: string;
  header: string;
  blurb: string;
}

const PRESETS: Preset[] = [
  {
    key: 'openai',
    label: 'OpenAI',
    kind: 'openai',
    id: 'openai',
    base_url: 'https://api.openai.com/v1',
    header: 'authorization',
    blurb: 'Chat Completions and Responses',
  },
  {
    key: 'anthropic',
    label: 'Anthropic',
    kind: 'anthropic',
    id: 'anthropic',
    base_url: 'https://api.anthropic.com',
    header: 'x-api-key',
    blurb: 'Messages API',
  },
  {
    key: 'openrouter',
    label: 'OpenRouter',
    kind: 'openai',
    id: 'openrouter',
    base_url: 'https://openrouter.ai/api/v1',
    header: 'authorization',
    blurb: 'Any OpenAI-compatible API',
  },
  {
    key: 'mcp',
    label: 'MCP server',
    kind: 'mcp',
    id: '',
    base_url: '',
    header: 'authorization',
    blurb: 'Remote server, Streamable HTTP',
  },
  {
    key: 'http',
    label: 'HTTP API',
    kind: 'http',
    id: '',
    base_url: '',
    header: 'authorization',
    blurb: 'Any paid API, priced per call',
  },
];

const KIND_LABEL: Record<RouteKind, string> = {
  openai: 'OpenAI-compatible',
  anthropic: 'Anthropic',
  mcp: 'MCP',
  http: 'HTTP',
};

export function KindIcon({ kind, className }: { kind: RouteKind; className?: string }) {
  const Icon = kind === 'mcp' ? Plug : kind === 'http' ? Globe : Sparkles;
  return <Icon className={className} />;
}

export function ProvidersPage() {
  const base = useBase();
  const source = useSource();
  const { search } = useLocation();
  const overview = useAsync(() => source.overview(), [source]);
  const routes = overview.data?.routes ?? [];
  const editing = routes.find((r) => r.id === search.get('edit')) ?? null;
  const creating = search.get('new');

  const close = () => navigate(`${base}/providers`, { replace: true });

  return (
    <>
      <PageHeader
        title="Providers"
        subtitle="The APIs and MCP servers your agents reach through Temir. Their keys stay here; agents only ever hold a Temir key."
        actions={
          <Button
            variant="primary"
            icon={<Plus className="size-4" />}
            onClick={() => navigate(`${base}/providers?new=1`)}
          >
            Add provider
          </Button>
        }
      />
      {!overview.data ? (
        <div className="grid h-60 place-items-center">
          <Spinner />
        </div>
      ) : routes.length === 0 ? (
        <Card>
          <Empty
            icon={<Waypoints className="size-5" />}
            title="No providers yet"
            action={
              <Button variant="primary" onClick={() => navigate(`${base}/providers?new=1`)}>
                Add your first provider
              </Button>
            }
          >
            Add OpenAI, Anthropic, an MCP server or any paid HTTP API. Temir stores the key
            encrypted and meters every call.
          </Empty>
        </Card>
      ) : (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
          {routes.map((route) => (
            <ProviderCard
              key={route.id}
              route={route}
              onOpen={() => navigate(`${base}/providers?edit=${route.id}`)}
            />
          ))}
        </div>
      )}
      {(editing || creating) && (
        <ProviderModal
          key={editing?.id ?? 'new'}
          route={editing}
          routes={routes}
          onClose={close}
          onSaved={() => {
            overview.reload();
            close();
          }}
        />
      )}
    </>
  );
}

function Stat({
  label,
  children,
  tone,
}: {
  label: string;
  children: ReactNode;
  tone?: 'bad' | 'warn';
}) {
  return (
    <div>
      <div className="text-ink-3">{label}</div>
      <div
        className={cx(
          'num mt-0.5 font-medium',
          tone === 'bad' && 'text-bad-ink',
          tone === 'warn' && 'text-warn-ink',
        )}
      >
        {children}
      </div>
    </div>
  );
}

function ProviderCard({ route, onOpen }: { route: RouteSummary; onOpen: () => void }) {
  return (
    <button
      onClick={onOpen}
      className="group flex flex-col rounded-2xl border border-line bg-surface p-5 text-left transition-[border,box-shadow] hover:border-line-strong hover:shadow-[0_8px_24px_-12px_rgba(0,0,0,0.18)]"
    >
      <div className="flex items-start justify-between gap-3">
        <div className="flex min-w-0 items-center gap-3">
          <span className="grid size-9 shrink-0 place-items-center rounded-xl border border-line bg-surface-2 text-ink-2">
            <KindIcon kind={route.kind} className="size-4.5" />
          </span>
          <div className="min-w-0">
            <div className="truncate font-semibold">{route.config.label || route.id}</div>
            <div className="truncate font-mono text-xs text-ink-3">
              /{route.kind === 'mcp' ? 'mcp' : 'p'}/{route.id}
            </div>
          </div>
        </div>
        <Badge>{KIND_LABEL[route.kind]}</Badge>
      </div>
      <div className="mt-4 truncate font-mono text-xs text-ink-2">{route.base_url}</div>
      <div className="mt-3 flex flex-wrap gap-1.5">
        {route.auth_header ? (
          <Badge tone="good" icon={<KeyRound className="size-3" />}>
            Key stored
          </Badge>
        ) : (
          <Badge tone="warn" icon={<KeyRound className="size-3" />}>
            No key
          </Badge>
        )}
        {route.config.fallback.length > 0 && (
          <Badge icon={<ArrowRight className="size-3" />}>
            Falls back to {route.config.fallback.join(', ')}
          </Badge>
        )}
        {route.config.per_call_usd_micros !== null && (
          <Badge>{usd(route.config.per_call_usd_micros)} / call</Badge>
        )}
        {Object.keys(route.config.tool_prices).length > 0 && (
          <Badge>{Object.keys(route.config.tool_prices).length} priced tools</Badge>
        )}
      </div>
      <div className="mt-auto grid grid-cols-4 gap-2 border-t border-line pt-4 text-xs [&:not(:first-child)]:mt-5">
        <Stat label="Calls">{count(route.today_calls)}</Stat>
        <Stat label="Spend">{usd(route.today_usd_micros)}</Stat>
        <Stat label="Errors" tone={route.today_errors > 0 ? 'bad' : undefined}>
          {count(route.today_errors)}
        </Stat>
        <Stat label="Failovers" tone={route.today_failovers > 0 ? 'warn' : undefined}>
          {count(route.today_failovers)}
        </Stat>
      </div>
    </button>
  );
}

function parsePrices(text: string): Record<string, number> | string {
  const out: Record<string, number> = {};
  for (const raw of text.split('\n')) {
    const line = raw.trim();
    if (!line) continue;
    const m = /^([\w.*:-]+)\s*[=:]\s*\$?\s*([\d.]+)$/.exec(line);
    if (!m) return `Could not read “${line}”. Use one “tool = 0.02” per line.`;
    out[m[1]!] = Math.round(Number(m[2]) * 1_000_000);
  }
  return out;
}

function ProviderModal({
  route,
  routes,
  onClose,
  onSaved,
}: {
  route: RouteSummary | null;
  routes: RouteSummary[];
  onClose: () => void;
  onSaved: () => void;
}) {
  const source = useSource();
  const isNew = !route;
  const [preset, setPreset] = useState<Preset>(() =>
    route ? PRESETS.find((p) => p.kind === route.kind)! : PRESETS[0]!,
  );
  const kind = route?.kind ?? preset.kind;
  const [id, setId] = useState(route?.id ?? preset.id);
  const [label, setLabel] = useState(route?.config.label ?? preset.label);
  const [baseUrl, setBaseUrl] = useState(route?.base_url ?? preset.base_url);
  const [secret, setSecret] = useState('');
  const [header, setHeader] = useState(route?.auth_header ?? preset.header);
  const [fallback, setFallback] = useState<string[]>(route?.config.fallback ?? []);
  const [perCall, setPerCall] = useState(
    microsToDollars(route?.config.per_call_usd_micros ?? null),
  );
  const [toolPrices, setToolPrices] = useState(
    Object.entries(route?.config.tool_prices ?? {})
      .map(([tool, micros]) => `${tool} = ${microsToDollars(micros)}`)
      .join('\n'),
  );
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);

  const fallbackOptions = useMemo(
    () => routes.filter((r) => r.id !== route?.id && r.kind === kind && kind !== 'mcp'),
    [routes, route, kind],
  );

  const choose = (p: Preset) => {
    setPreset(p);
    setId(p.id);
    setLabel(p.label === 'MCP server' || p.label === 'HTTP API' ? '' : p.label);
    setBaseUrl(p.base_url);
    setHeader(p.header);
    setFallback([]);
  };

  const save = async () => {
    setError(null);
    const perCallMicros = dollarsToMicros(perCall);
    if (Number.isNaN(perCallMicros)) return setError('Per-call price must be a dollar amount.');
    const prices = parsePrices(toolPrices);
    if (typeof prices === 'string') return setError(prices);
    const input: RouteInput = {
      kind,
      base_url: baseUrl.trim(),
      auth_header: header.trim().toLowerCase() || undefined,
      config: {
        label: label.trim(),
        fallback,
        per_call_usd_micros: perCallMicros,
        tool_prices: prices,
      },
    };
    if (secret.trim()) input.secret = secret.trim();
    setSaving(true);
    try {
      if (isNew) await source.createRoute({ ...input, id: id.trim().toLowerCase() });
      else await source.updateRoute(route.id, input);
      onSaved();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setSaving(false);
    }
  };

  const remove = async () => {
    if (!route) return;
    if (!confirmDelete) return setConfirmDelete(true);
    setSaving(true);
    try {
      await source.deleteRoute(route.id);
      onSaved();
    } catch (e) {
      setError((e as Error).message);
      setSaving(false);
    }
  };

  const priced = kind === 'mcp' || kind === 'http';

  return (
    <Modal
      open
      onClose={onClose}
      width={600}
      title={isNew ? 'Add a provider' : `Edit ${route.config.label || route.id}`}
      subtitle={
        isNew ? (
          'Agents call it through Temir with their own key. Temir adds the real credentials upstream.'
        ) : (
          <span className="font-mono">{route.id}</span>
        )
      }
      footer={
        <>
          {!isNew && (
            <Button
              variant="danger"
              className="mr-auto"
              icon={<Trash2 className="size-4" />}
              onClick={remove}
              disabled={saving}
            >
              {confirmDelete ? 'Click again to delete' : 'Delete'}
            </Button>
          )}
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button variant="primary" loading={saving} onClick={save}>
            {isNew ? 'Add provider' : 'Save changes'}
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        {isNew && (
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
            {PRESETS.map((p) => (
              <button
                key={p.key}
                type="button"
                onClick={() => choose(p)}
                className={cx(
                  'flex items-start gap-2.5 rounded-xl border p-3 text-left transition-colors',
                  preset.key === p.key
                    ? 'border-accent bg-accent-wash ring-3 ring-accent/10'
                    : 'border-line hover:border-line-strong hover:bg-surface-2',
                )}
              >
                <KindIcon
                  kind={p.kind}
                  className={cx(
                    'mt-0.5 size-4 shrink-0',
                    preset.key === p.key ? 'text-accent-ink' : 'text-ink-3',
                  )}
                />
                <span className="min-w-0">
                  <span className="block text-[13px] font-semibold">{p.label}</span>
                  <span className="block text-[11.5px] leading-snug text-ink-3">{p.blurb}</span>
                </span>
              </button>
            ))}
          </div>
        )}
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          {isNew && (
            <Field
              label="Route name"
              hint={`Agents call ${kind === 'mcp' ? '/mcp/' : '/p/'}${id || 'name'}`}
            >
              <Input
                value={id}
                onChange={(e) => setId(e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, '-'))}
                placeholder={kind === 'mcp' ? 'github' : 'my-api'}
              />
            </Field>
          )}
          <Field label="Display name">
            <Input
              value={label}
              onChange={(e) => setLabel(e.target.value)}
              placeholder="GitHub MCP"
            />
          </Field>
        </div>
        <Field label={kind === 'mcp' ? 'MCP server URL' : 'Base URL'} hint="Must be https.">
          <Input
            value={baseUrl}
            onChange={(e) => setBaseUrl(e.target.value)}
            placeholder={
              kind === 'mcp' ? 'https://mcp.example.com/mcp' : 'https://api.example.com/v1'
            }
            className="font-mono text-[13px]"
          />
        </Field>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-[1fr_180px]">
          <Field
            label="API key"
            hint={
              route?.auth_header
                ? 'A key is stored. Leave empty to keep it.'
                : 'Encrypted with AES-GCM before it is stored.'
            }
          >
            <Input
              type="password"
              autoComplete="off"
              value={secret}
              onChange={(e) => setSecret(e.target.value)}
              placeholder={route?.auth_header ? '••••••••••••' : 'sk-…'}
            />
          </Field>
          <Field label="Sent as header">
            <Input
              value={header}
              onChange={(e) => setHeader(e.target.value)}
              className="font-mono text-[13px]"
            />
          </Field>
        </div>
        {fallbackOptions.length > 0 && (
          <Field
            label="Fail over to"
            hint="On 429, 5xx, timeouts and network errors, Temir retries the same request on these, in order."
          >
            <div className="flex flex-wrap gap-1.5">
              {fallbackOptions.map((r) => {
                const on = fallback.includes(r.id);
                return (
                  <button
                    key={r.id}
                    type="button"
                    onClick={() =>
                      setFallback(on ? fallback.filter((x) => x !== r.id) : [...fallback, r.id])
                    }
                    className={cx(
                      'h-7 rounded-lg border px-2.5 text-[13px] font-medium transition-colors',
                      on
                        ? 'border-accent bg-accent-wash text-accent-ink'
                        : 'border-line text-ink-2 hover:border-line-strong',
                    )}
                  >
                    {on && <span className="num mr-1 text-xs">{fallback.indexOf(r.id) + 1}.</span>}
                    {r.config.label || r.id}
                  </button>
                );
              })}
            </div>
          </Field>
        )}
        {priced ? (
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-[180px_1fr]">
            <Field label="Price per call" hint="Counted against budgets.">
              <Input
                prefix="$"
                value={perCall}
                onChange={(e) => setPerCall(e.target.value)}
                placeholder="0.00"
              />
            </Field>
            {kind === 'mcp' && (
              <Field
                label="Tool prices"
                hint="One per line. Overrides the per-call price for that tool."
              >
                <textarea
                  value={toolPrices}
                  onChange={(e) => setToolPrices(e.target.value)}
                  rows={3}
                  placeholder={'create_refund = 0.02\nsearch_* = 0.001'}
                  className="w-full rounded-[10px] border border-line bg-surface px-3 py-2 font-mono text-[13px] text-ink outline-none placeholder:text-ink-3 hover:border-line-strong focus:border-accent focus:ring-3 focus:ring-accent/15"
                />
              </Field>
            )}
          </div>
        ) : (
          <p className="rounded-xl bg-surface-2 px-3 py-2.5 text-xs text-ink-3">
            Token prices come from Temir’s built-in table for current OpenAI and Anthropic models. A
            model Temir does not know is still allowed and receipted, marked as unpriced.
          </p>
        )}
        {error && <p className="text-[13px] text-bad-ink">{error}</p>}
      </div>
    </Modal>
  );
}
