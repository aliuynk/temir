import { useEffect } from 'react';

import { Button, Empty } from '../../components/ui';
import { MODEL_SALES } from '../../lib/features';
import { navigate, useLocation } from '../../lib/router';
import { SourceProvider } from '../../lib/source';
import type { Source } from '../../lib/types';
import { AgentsPage } from './agents';
import { BillingPage } from './billing';
import { ConnectPage } from './connect';
import { ModelsPage } from './models';
import { OverviewPage } from './overview';
import { ProvidersPage } from './providers';
import { ReceiptsPage } from './receipts';
import { SettingsPage } from './settings';
import { Shell } from './shell';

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

/** The workspace dashboard, for the live API (/app) or the in-browser demo (/demo). */
export function Dashboard({ base, source }: { base: string; source: Source }) {
  const { path } = useLocation();
  const sub = path.slice(base.length);
  useEffect(() => {
    document.title = `${TITLES[sub] ?? 'Temir'} · Temir${source.mode === 'demo' ? ' demo' : ''}`;
  }, [sub, source.mode]);
  let page;
  // Without model sales there is nothing to buy credit for: those pages do not exist.
  switch (MODEL_SALES || (sub !== '/models' && sub !== '/billing') ? sub : null) {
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
      page = (
        <Empty
          title="Nothing here"
          action={<Button onClick={() => navigate(base)}>Go back</Button>}
        >
          This page does not exist.
        </Empty>
      );
  }
  return (
    <SourceProvider source={source}>
      <Shell base={base}>{page}</Shell>
    </SourceProvider>
  );
}
