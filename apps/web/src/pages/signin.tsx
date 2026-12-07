import { ArrowRight, KeyRound } from 'lucide-react';
import { useState } from 'react';

import { PublicPage } from '../components/public-nav';
import { Button, Card, Field, Input } from '../components/ui';
import { ApiSource, storeAdminKey, workspaceFromKey } from '../lib/api';
import { Link, navigate } from '../lib/router';

export function SignInPage() {
  const [key, setKey] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const submit = async () => {
    const trimmed = key.trim();
    if (!workspaceFromKey(trimmed)) {
      setError(
        trimmed.startsWith('tmr_')
          ? 'That is an agent key. Sign in with the admin key (tma_…).'
          : 'Admin keys look like tma_w…_… .',
      );
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await new ApiSource(trimmed).overview();
      storeAdminKey(trimmed);
      navigate('/app');
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <PublicPage>
      <div className="mx-auto max-w-[460px] pt-6 sm:pt-12">
        <div className="mb-8 text-center">
          <h1 className="display text-[44px] sm:text-[52px]">
            Welcome back.
            <br />
            <span className="serif text-[1.06em] text-ink-3">The limits held.</span>
          </h1>
        </div>
        <Card className="p-7 shadow-pop">
          <div className="flex items-center gap-3">
            <span className="grid size-10 place-items-center rounded-2xl bg-accent-wash text-accent-ink">
              <KeyRound className="size-5" />
            </span>
            <div>
              <h2 className="text-[16px] font-semibold tracking-[-0.015em]">
                Sign in to your workspace
              </h2>
              <p className="text-[13px] text-ink-3">Your admin key stays in this browser.</p>
            </div>
          </div>
          <form
            className="mt-6 space-y-4"
            onSubmit={(e) => {
              e.preventDefault();
              void submit();
            }}
          >
            <Field label="Admin key" error={error}>
              <Input
                autoFocus
                type="password"
                autoComplete="off"
                value={key}
                onChange={(e) => setKey(e.target.value)}
                placeholder="tma_w…"
                className="font-mono text-[13px]"
              />
            </Field>
            <Button type="submit" variant="primary" size="lg" loading={busy} className="w-full">
              Sign in <ArrowRight className="size-4" />
            </Button>
          </form>
        </Card>
        <p className="mt-5 text-center text-[13px] text-ink-3">
          No workspace yet?{' '}
          <Link href="/start" className="font-medium text-ink-2 hover:text-ink">
            Create one
          </Link>{' '}
          or{' '}
          <Link href="/demo" className="font-medium text-ink-2 hover:text-ink">
            look around the demo
          </Link>
          .
        </p>
      </div>
    </PublicPage>
  );
}
