import { AlertTriangle, BellRing, ExternalLink, FileKey2, LogOut, Save } from 'lucide-react';
import { useEffect, useState, type ReactNode } from 'react';

import { Code } from '../../components/code';
import { Button, Callout, Card, CopyButton, Field, Input, Spinner } from '../../components/ui';
import { storeAdminKey } from '../../lib/api';
import { dateTime } from '../../lib/format';
import { navigate } from '../../lib/router';
import { useAsync, useSource } from '../../lib/source';
import { PageHeader } from './shell';

function Section({
  title,
  description,
  children,
}: {
  title: string;
  description: ReactNode;
  children: ReactNode;
}) {
  return (
    <div className="grid grid-cols-1 gap-4 border-t border-line py-7 first:border-t-0 first:pt-0 md:grid-cols-[260px_minmax(0,1fr)] md:gap-10">
      <div>
        <h2 className="text-[15px] font-semibold tracking-[-0.01em]">{title}</h2>
        <p className="mt-1 text-[13px] text-ink-3">{description}</p>
      </div>
      <div className="min-w-0">{children}</div>
    </div>
  );
}

export function SettingsPage() {
  const source = useSource();
  const info = useAsync(() => source.workspace(), [source]);
  const overview = useAsync(() => source.overview(), [source]);
  const [name, setName] = useState('');
  const [webhook, setWebhook] = useState('');
  const [retention, setRetention] = useState('90');
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!info.data) return;
    setName(info.data.name);
    setWebhook(info.data.alert_webhook);
    setRetention(String(info.data.retention_days));
  }, [info.data]);

  if (!info.data) {
    return (
      <div className="grid h-60 place-items-center">
        <Spinner />
      </div>
    );
  }

  const dirty =
    name !== info.data.name ||
    webhook !== info.data.alert_webhook ||
    retention !== String(info.data.retention_days);
  const jwksUrl = `${source.issuer}/.well-known/temir-keys.json`;
  const dev = overview.data?.signing.dev;

  const save = async () => {
    setSaving(true);
    setError(null);
    try {
      await source.updateWorkspace({
        name,
        alert_webhook: webhook.trim(),
        retention_days: Number(retention),
      });
      info.reload();
      setSaved(true);
      setTimeout(() => setSaved(false), 1800);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <>
      <PageHeader
        title="Settings"
        subtitle={`Workspace ${info.data.id} · created ${dateTime(info.data.created_at)}`}
        actions={
          <Button
            variant="primary"
            icon={<Save className="size-4" />}
            disabled={!dirty}
            loading={saving}
            onClick={save}
          >
            {saved ? 'Saved' : 'Save changes'}
          </Button>
        }
      />
      {error && (
        <div className="mb-4">
          <Callout tone="bad">{error}</Callout>
        </div>
      )}
      <Card className="p-6 md:p-8">
        <Section title="Workspace" description="Shown in the dashboard and on alerts.">
          <div className="grid grid-cols-1 max-w-xl gap-4 sm:grid-cols-2">
            <Field label="Name">
              <Input value={name} onChange={(e) => setName(e.target.value)} />
            </Field>
            <Field label="Workspace ID">
              <div className="flex gap-2">
                <Input readOnly value={info.data.id} className="font-mono text-[13px]" />
                <CopyButton value={info.data.id} label="" />
              </div>
            </Field>
          </div>
        </Section>

        <Section
          title="Budget alerts"
          description="Temir posts when an agent passes 80% and 100% of its daily budget. Works with Slack, Discord (append /slack) and any webhook."
        >
          <div className="max-w-xl space-y-3">
            <Field label="Webhook URL" hint="Leave empty to turn alerts off.">
              <Input
                value={webhook}
                onChange={(e) => setWebhook(e.target.value)}
                placeholder="https://hooks.slack.com/services/…"
                className="font-mono text-[13px]"
              />
            </Field>
            <div className="flex items-start gap-2.5 rounded-xl bg-surface-2 px-3 py-2.5 text-[13px] text-ink-2">
              <BellRing className="mt-0.5 size-4 shrink-0 text-warn" />
              <span className="font-mono text-[12.5px]">
                Temir: support-bot has used 80% of its daily budget ($4.02 of $5.00).
              </span>
            </div>
          </div>
        </Section>

        <Section
          title="Retention"
          description="Receipts older than this are deleted every night. Export them first if you need them for longer: the chain stays verifiable from any point. Spend totals are kept for 400 days, so budgets and charts are not affected."
        >
          <div className="max-w-[200px]">
            <Field label="Keep receipts for">
              <Input
                value={retention}
                onChange={(e) => setRetention(e.target.value.replace(/\D/g, ''))}
                suffix="days"
                inputMode="numeric"
              />
            </Field>
          </div>
        </Section>

        <Section
          title="Signing key"
          description="Receipts are signed with Ed25519. The public key is published so anyone can check a receipt without asking you or us."
        >
          <div className="max-w-xl space-y-4">
            {dev && (
              <Callout
                tone="warn"
                icon={<AlertTriangle className="size-4" />}
                title="Development key in use"
              >
                This deployment signs with the built-in development key, which is public. Run{' '}
                <code className="font-mono">pnpm keys</code> and set TEMIR_SIGNING_KEY before you
                rely on these receipts.
              </Callout>
            )}
            <Field label="Key ID (kid)">
              <div className="flex gap-2">
                <Input readOnly value={info.data.signing} className="font-mono text-[12px]" />
                <CopyButton value={info.data.signing} label="" />
              </div>
            </Field>
            <div className="flex flex-wrap items-center gap-2 text-[13px]">
              <FileKey2 className="size-4 text-ink-3" />
              {source.mode === 'live' ? (
                <a
                  href={jwksUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1 font-mono text-[12.5px] text-accent-ink hover:underline"
                >
                  /.well-known/temir-keys.json <ExternalLink className="size-3" />
                </a>
              ) : (
                <span className="font-mono text-[12.5px] text-ink-2">
                  /.well-known/temir-keys.json
                </span>
              )}
            </div>
            <div>
              <div className="mb-1.5 text-[13px] font-medium">
                Verify an export from the command line
              </div>
              <Code>{`npx @temir/receipt receipts.jsonl \\
  --issuer ${source.mode === 'live' ? source.issuer : 'https://your-temir.workers.dev'} \\
  --checkpoint checkpoint.json`}</Code>
            </div>
          </div>
        </Section>

        {source.mode === 'live' && (
          <Section
            title="Admin key"
            description="This browser is signed in with the workspace admin key. Anyone with it can change budgets and read receipts."
          >
            <Button
              variant="danger"
              icon={<LogOut className="size-4" />}
              onClick={() => {
                storeAdminKey(null);
                navigate('/signin');
              }}
            >
              Sign out of this browser
            </Button>
          </Section>
        )}
      </Card>
    </>
  );
}
