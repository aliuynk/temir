import '@fontsource-variable/geist';
import '@fontsource-variable/geist-mono';
import '@fontsource/instrument-serif/latin-400.css';
import '@fontsource/instrument-serif/latin-400-italic.css';
import './styles.css';

import { lazy, StrictMode, Suspense, useEffect, useMemo, useState, type ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import { MotionConfig } from 'motion/react';

import { PublicPage } from './components/public-nav';
import { Button, Empty, Spinner } from './components/ui';
import { ApiSource, storedAdminKey } from './lib/api';
import { MODEL_SALES } from './lib/features';
import { match, navigate, RouterProvider, useLocation } from './lib/router';
import { LandingPage } from './pages/landing';

/*
 * The landing page ships in the first bundle; everything else loads when it is first
 * visited, so a visitor reading the story never downloads the dashboard.
 */
const Dashboard = lazy(() =>
  import('./pages/app/dashboard').then((m) => ({ default: m.Dashboard })),
);
const PublicModelsPage = lazy(() =>
  import('./pages/models').then((m) => ({ default: m.PublicModelsPage })),
);
const PublicReceiptPage = lazy(() =>
  import('./pages/receipt-public').then((m) => ({ default: m.PublicReceiptPage })),
);
const LegalPage = lazy(() => import('./pages/legal').then((m) => ({ default: m.LegalPage })));
const SignInPage = lazy(() => import('./pages/signin').then((m) => ({ default: m.SignInPage })));
const StartPage = lazy(() => import('./pages/start').then((m) => ({ default: m.StartPage })));
const VerifyPage = lazy(() => import('./pages/verify').then((m) => ({ default: m.VerifyPage })));

function Loading() {
  return (
    <div className="grid min-h-dvh place-items-center bg-page">
      <Spinner className="size-5" />
    </div>
  );
}

function Lazy({ children }: { children: ReactNode }) {
  return <Suspense fallback={<Loading />}>{children}</Suspense>;
}

function DemoDashboard() {
  const [source, setSource] = useState<import('./lib/types').Source | null>(null);
  useEffect(() => {
    void import('./lib/demo').then((m) => setSource(m.demoSource()));
  }, []);
  if (!source) return <Loading />;
  return <Dashboard base="/demo" source={source} />;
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

function NotFound() {
  return (
    <PublicPage>
      <Empty title="Nothing here" action={<Button onClick={() => navigate('/')}>Go back</Button>}>
        This page does not exist. If you followed a receipt link, check that it was copied whole.
      </Empty>
    </PublicPage>
  );
}

const PUBLIC_TITLES: Record<string, string> = {
  '/verify': 'Verify receipts',
  '/start': 'Get started',
  '/signin': 'Sign in',
  ...(MODEL_SALES ? { '/models': 'Models and prices' } : {}),
  '/terms': 'Terms of Service',
  '/privacy': 'Privacy Policy',
  '/refunds': 'Refund and Cancellation Policy',
  '/acceptable-use': 'Acceptable Use Policy',
};

const LEGAL = ['/terms', '/privacy', '/refunds', '/acceptable-use'] as const;
const isLegal = (path: string): path is (typeof LEGAL)[number] =>
  (LEGAL as readonly string[]).includes(path);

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
  if (path === '/verify')
    return (
      <Lazy>
        <VerifyPage />
      </Lazy>
    );
  if (path === '/start')
    return (
      <Lazy>
        <StartPage />
      </Lazy>
    );
  if (path === '/signin')
    return (
      <Lazy>
        <SignInPage />
      </Lazy>
    );
  if (isLegal(path))
    return (
      <Lazy>
        <LegalPage path={path} />
      </Lazy>
    );
  if (path === '/models' && MODEL_SALES)
    return (
      <Lazy>
        <PublicModelsPage />
      </Lazy>
    );
  const receipt = match('/r/:ws/:id', path);
  if (receipt)
    return (
      <Lazy>
        <PublicReceiptPage ws={receipt.ws!} id={receipt.id!} />
      </Lazy>
    );
  if (path === '/demo' || path.startsWith('/demo/'))
    return (
      <Lazy>
        <DemoDashboard />
      </Lazy>
    );
  if (path === '/app' || path.startsWith('/app/'))
    return (
      <Lazy>
        <LiveDashboard />
      </Lazy>
    );
  return <NotFound />;
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <MotionConfig reducedMotion="user">
      <RouterProvider>
        <Routes />
      </RouterProvider>
    </MotionConfig>
  </StrictMode>,
);
