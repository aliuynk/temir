import '@fontsource-variable/geist';
import '@fontsource-variable/geist-mono';
import './styles.css';

import { StrictMode, useEffect, useMemo } from 'react';
import { createRoot } from 'react-dom/client';

import { PublicPage } from './components/public-nav';
import { Button, Empty } from './components/ui';
import { ApiSource, storedAdminKey } from './lib/api';
import { demoSource } from './lib/demo';
import { match, navigate, RouterProvider, useLocation } from './lib/router';
import { SourceProvider } from './lib/source';
import type { Source } from './lib/types';
import { AgentsPage } from './pages/app/agents';
import { BillingPage } from './pages/app/billing';
import { ConnectPage } from './pages/app/connect';
import { ModelsPage } from './pages/app/models';
import { OverviewPage } from './pages/app/overview';
import { ProvidersPage } from './pages/app/providers';
import { ReceiptsPage } from './pages/app/receipts';
import { SettingsPage } from './pages/app/settings';
import { Shell } from './pages/app/shell';
import { LandingPage } from './pages/landing';
import { PublicModelsPage } from './pages/models';
import { PublicReceiptPage } from './pages/receipt-public';
import { SignInPage } from './pages/signin';
import { StartPage } from './pages/start';
import { VerifyPage } from './pages/verify';

const TITLES: Record<string, string> = {
  '': 'Overview',
  '/agents': 'Agents',
  '/receipts': 'Receipts',
  '/models': 'Models',
  '/providers': 'Providers',
  '/connect': 'Connect',
  '/billing': 'Billing',
  '/settings': 'Settings',
};

function Dashboard({ base, source }: { base: string; source: Source }) {
  const { path } = useLocation();
  const sub = path.slice(base.length);
  useEffect(() => {
    document.title = `${TITLES[sub] ?? 'Temir'} · Temir${source.mode === 'demo' ? ' demo' : ''}`;
  }, [sub, source.mode]);
  let page;
  switch (sub) {
    case '':
      page = <OverviewPage />;
      break;
    case '/agents':
      page = <AgentsPage />;
      break;
    case '/receipts':
      page = <ReceiptsPage />;
      break;
    case '/models':
      page = <ModelsPage />;
      break;
    case '/billing':
      page = <BillingPage />;
      break;
    case '/providers':
      page = <ProvidersPage />;
      break;
    case '/connect':
      page = <ConnectPage />;
      break;
    case '/settings':
      page = <SettingsPage />;
      break;
    default:
      page = <NotFound inside />;
  }
  return (
    <SourceProvider source={source}>
      <Shell base={base}>{page}</Shell>
    </SourceProvider>
  );
}

function LiveDashboard() {
  const key = storedAdminKey();
  const source = useMemo(() => (key ? new ApiSource(key) : null), [key]);
  useEffect(() => {
    if (!source) navigate('/signin', { replace: true });
  }, [source]);
  if (!source) return null;
  return <Dashboard base="/app" source={source} />;
}

function NotFound({ inside }: { inside?: boolean }) {
  const body = (
    <Empty
      title="Nothing here"
      action={
        <Button
          onClick={() =>
            navigate(
              inside ? (window.location.pathname.startsWith('/demo') ? '/demo' : '/app') : '/',
            )
          }
        >
          Go back
        </Button>
      }
    >
      This page does not exist. If you followed a receipt link, check that it was copied whole.
    </Empty>
  );
  return inside ? body : <PublicPage>{body}</PublicPage>;
}

const PUBLIC_TITLES: Record<string, string> = {
  '/verify': 'Verify receipts',
  '/start': 'Get started',
  '/signin': 'Sign in',
  '/models': 'Models and prices',
};

function Routes() {
  const { path } = useLocation();
  useEffect(() => {
    if (path.startsWith('/app') || path.startsWith('/demo')) return;
    const page = PUBLIC_TITLES[path] ?? (path.startsWith('/r/') ? 'Receipt' : null);
    document.title = page
      ? `${page} · Temir`
      : 'Temir · spend limits and signed receipts for AI agents';
  }, [path]);

  if (path === '/') return <LandingPage />;
  if (path === '/verify') return <VerifyPage />;
  if (path === '/start') return <StartPage />;
  if (path === '/signin') return <SignInPage />;
  if (path === '/models') return <PublicModelsPage />;
  const receipt = match('/r/:ws/:id', path);
  if (receipt) return <PublicReceiptPage ws={receipt.ws!} id={receipt.id!} />;
  if (path === '/demo' || path.startsWith('/demo/'))
    return <Dashboard base="/demo" source={demoSource()} />;
  if (path === '/app' || path.startsWith('/app/')) return <LiveDashboard />;
  return <NotFound />;
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <RouterProvider>
      <Routes />
    </RouterProvider>
  </StrictMode>,
);
