Status: Active
Owner: Web

# Web UI Architecture

## Overview

The `apps/web` application is a Next.js 16 project that serves two distinct "surfaces" for different user personas:

1.  **Marketplace (Public)**: The public-facing App Store for AI helpers.
2.  **Console (Private)**: The authenticated dashboard for Builders and Admins.
3.  **Hosted/Embed (End-user)**: White-label/iframe surfaces that run helpers via the same manifest pipeline.

### Current Implementation Snapshot

- **Run engine**: Shared across Console and Hosted/Embed via `apps/web/src/features/run-engine/use-run-engine.ts` (centralized payload construction, polling, status/error handling, price labels).
- **Manifest-driven UI**: `ManifestForm` renders inputs from the manifest; `ResultsViewer` renders outputs using the declared manifest schema plus any additional backend fields. File upload orchestration is not yet implemented (planned: presigned upload + redaction hints).
- **Marketplace**: List/detail pages backed by the catalog API and the canonical `MarketplaceHelper` shape. Some historic components/tests have been realigned to manifest-backed data only.
- **Surfaces parity**: Console and Hosted/Embed now use the same run lifecycle; Slack/Notion remain planned (API/proxy pieces exist).
- **API client**: Calls go through `@temir/api-client`, which validates responses against `@temir/schemas` at runtime to catch drift early. Types are generated from `openapi/openapi.yaml` via `pnpm --filter @temir/api-client codegen` (openapi-typescript) and overlaid with runtime validation.
- **Data layer (client)**: SWR-based hooks standardize fetching/caching for catalog helpers, hosted apps, and console helpers (`useMarketplaceHelper[s]`, `useHostedApp`, `useConsoleHelper[s]`). Server routes can continue to use direct data fetch functions with Next.js caching when appropriate.

## 1. Surface Separation

We strictly separate these surfaces using Next.js Route Groups and Layouts to ensure distinct visual identities and security contexts.

### Marketplace (`/`)

- **URL**: Root path `/`
- **Target Audience**: Buyers, Public Visitors
- **Design**: High-impact, marketing-focused, "App Store" aesthetic.
- **Layout**: `apps/web/src/app/(marketplace)/layout.tsx`

### Console (`/console`)

- **URL**: `/console/*`
- **Target Audience**: Builders, Host Operators, Admins
- **Design**: Dense, functional, dashboard-style (Sidebars, Data Tables, Forms).
- **Layout**: `apps/web/src/app/console/layout.tsx`
- **Key Views**:
  - `/console/helpers` — helper list and Console Runner entry.
  - `/console/helpers/[helperId]` — manifest-driven Console Runner using the shared form engine.
  - `/console/runs/[runId]` — run + receipt viewer, showing status, raw outputs, events timeline, and receipt JSON.

### Hosted Apps (`/(hosted)/[subdomain]`)

- **URL**: `/{subdomain}` within the `(hosted)` group.
- **Target Audience**: End-users of white-label helpers.
- **Design**: Minimal, brandable surfaces that render manifest-driven forms and results.
- **Implementation**: Uses the same manifest form engine and run pipeline as Console, via `HostedRunner`.
- **Data source**: Looks up installs and manifests via `/hosted-apps/{subdomain}`.

#### Hosted Sessions (End‑User Auth)

Hosted/Embed are end-user surfaces; end users are not Clerk users by default. For long-term correctness and security, Hosted/Embed should rely on a **hosted session** (HTTP-only cookie) rather than Clerk auth:

- Cookie identifies a `hosted_session_id` which the API uses to resolve an end-user `actor_id`.
- Per-user OAuth connectors (GA4, Gmail, etc.) bind grants to this `actor_id` (see `docs/connectors-and-grants.md`).
- Hosted “Connect” flows are browser-native and resume the wizard after callback (see `docs/oauth2-surface-flows.md`).

This implies a dedicated set of Hosted endpoints for:

- creating runs on behalf of a hosted install (rate-limited, token-bound)
- discovery endpoints for dynamic inputs (properties, metrics, validation)

Runs remain atomic; the stepper UI resolves inputs before run creation (see `docs/interactive-wizards.md`).

#### Picker Registry (Dynamic Inputs)

Hosted/Console/Slack should not implement connector pickers ad-hoc. Dynamic enums and dependent selections should be backed by the **Picker Registry** (Tier 1 platform pickers, Tier 2 tenant declarative compositions, Tier 3 reviewed community inclusion) so the same manifest-driven input renders consistently across surfaces.

See `docs/picker-registry.md`.

### Embed (`/embed`)

- **URL**: `/embed`
- **Target Audience**: End-users interacting via embedded widgets on third-party sites.
- **Design**: Iframe-friendly surface that renders the shared manifest form and run output.
- **Implementation**: Uses `HostedRunner` with `surface="embed"` and is driven by query params (e.g., `subdomain` for hosted lookup).

### Run Engine (shared across surfaces)

- **Module**: `apps/web/src/features/run-engine/use-run-engine.ts`
- **Responsibilities**: Build run payload via injected builder, issue `createRun`, poll `getRun` with backoff slots, handle terminal states (`succeeded/failed/cancelled/refunded`), normalize errors, and expose a hook to surfaces.
- **Consumers**: Console runner, Hosted runner, Embed runner. Slack/Notion surfaces should reuse the same contract when added.

### Console Runner Outputs & Reuse

- **Policy**: Outputs shown in the Console Runner are first-class, reusable artifacts. Any output that appears in a run should be (a) re-used as an input to future runs, (b) exported or shared in a structured way, and (c) promotable into acceptance tests—without copy/paste or leaving the platform.
- **Stages**:
  - Stage 1: Re-run with the same inputs from a run detail view and provide copy/export actions on each output card (text, JSON, files).
  - Stage 2: “Use as input in new run” from an output card, with a minimal mapping UI between outputs and target helper inputs.
  - Stage 3: “Promote run to test case” so builders can turn real runs (inputs + outputs) into acceptance tests for their helpers.

## 2. Feature-Based Architecture

To ensure scalability as the application grows, we adopt a **Feature-Based Architecture**. Instead of grouping files by technical type (e.g., all components in one folder), we group them by **Domain Feature**.

### Directory Structure

```
apps/web/src/
├── app/                 # Next.js App Router (Pages & Layouts only)
│   ├── (marketplace)/   # Public routes
│   └── console/         # Private routes
├── features/            # Domain Logic & State
│   ├── auth/            # Authentication feature (AuthProvider, etc.)
│   ├── marketplace/     # Marketplace specific logic
│   ├── console/         # Console specific logic
│   ├── manifest-form/   # Shared manifest-driven form engine
│   └── hosted/          # Hosted + embed runners (reusing manifest form)
├── components/          # Shared UI Components (Generic)
├── lib/                 # Shared Utilities
└── types/               # Shared Types
```

### Rules

1.  **Features are Self-Contained**: A feature directory should contain its own components, hooks, and types if they are specific to that feature.
2.  **Shared UI**: Generic UI elements (Buttons, Cards, Inputs) MUST go into `packages/ui`.
    - We are actively migrating generic components from `apps/web` to `packages/ui` (e.g., `ThemeSwitcher`, `FilterGroup`).
    - Always check `packages/ui` before building a new generic component.
3.  **Colocation**: Keep code close to where it is used.

## 3. API Access & Contracts

The web app does not call `fetch` directly for backend APIs. Instead it uses a shared API client:

- **Package**: `@temir/api-client` (`packages/api-client`)
- **Base URL**: derived from `NEXT_PUBLIC_API_BASE_URL`, with `/v1` appended if missing.
- **Responsibilities**:
  - Typed helpers for run lifecycle (`createRun`, `getRun`, `getRunReceipt`), aligned with `openapi/openapi.yaml` and the `RunsController` / `ReceiptController` in `apps/api`.
  - Catalog helpers (`getCatalogHelpers`, `getCatalogHelper`) backed by `CatalogController`.
  - Hosted app lookup (`getHostedAppBySubdomain`) backed by `HostedAppsController`.
  - Shared TypeScript types for run payloads and responses to keep UI, API, and Temporal in sync.

Feature modules in `apps/web` (Console, Hosted, Embed, future Marketplace) should import from `@temir/api-client` (via thin feature-specific wrappers) instead of issuing their own `fetch` calls. This keeps the web surfaces contract-driven and reduces drift as the API evolves.

## 4. State Management (Zustand)

The application uses **Zustand** for lightweight, TypeScript-first client-side state management. Zustand was chosen over Redux/Context for its minimal boilerplate, excellent TypeScript support, and built-in persistence middleware.

### Store Architecture

```
apps/web/src/stores/
├── index.ts           # Re-exports all stores
├── auth-store.ts      # Authentication & tenant context
├── ui-store.ts        # UI state (sidebar, command menu)
└── run-store.ts       # Active runs & SSE event state
```

### Stores

| Store          | Purpose                              | Persistence     |
| -------------- | ------------------------------------ | --------------- |
| `useAuthStore` | Current tenant, user role            | ✅ localStorage |
| `useUiStore`   | Sidebar collapsed, command menu open | ❌ Session only |
| `useRunStore`  | Active runs, SSE events by runId     | ❌ Session only |

### `useAuthStore`

Manages tenant context and user authentication state:

```typescript
interface AuthState {
  currentTenant: TenantInfo | null;
  setCurrentTenant: (tenant: TenantInfo | null) => void;
}

// Usage
const { currentTenant, setCurrentTenant } = useAuthStore();
```

Persisted to `localStorage` via Zustand's `persist` middleware so tenant selection survives page refresh.

### `useUiStore`

Manages ephemeral UI state:

```typescript
interface UiState {
  isSidebarOpen: boolean;
  isCommandMenuOpen: boolean;
  toggleSidebar: () => void;
  setSidebarOpen: (isOpen: boolean) => void;
  toggleCommandMenu: () => void;
  setCommandMenuOpen: (isOpen: boolean) => void;
}

// Usage
const { isSidebarOpen, toggleSidebar, isCommandMenuOpen } = useUiStore();
```

### `useRunStore`

Manages active run state and SSE events:

```typescript
interface RunState {
  activeRuns: Record<string, { run: RunResponse; events: RunEvent[] }>;
  addRun: (runId: string, run: RunResponse) => void;
  updateRun: (runId: string, run: RunResponse) => void;
  addRunEvent: (runId: string, event: RunEvent) => void;
  removeRun: (runId: string) => void;
}

// Usage with SSE hook
const { activeRuns, addRunEvent } = useRunStore();
useRunSse(runId, (event) => addRunEvent(runId, event));
```

### Best Practices

1. **Selector Functions**: Use selectors to avoid unnecessary re-renders:

   ```typescript
   const isSidebarOpen = useUiStore((state) => state.isSidebarOpen);
   ```

2. **Actions in Store**: Keep state mutations inside the store, not in components.

3. **Derived State**: Compute derived values in selectors, not in store state.

---

## 5. Data Fetching (TanStack Query)

The application uses **TanStack Query (React Query)** for server state management. This provides caching, background refetching, optimistic updates, and stale-while-revalidate patterns.

### Query Client Configuration

```typescript
// apps/web/src/lib/query-client.ts
export const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 60 * 1000, // 1 minute
      gcTime: 5 * 60 * 1000, // 5 minutes
      retry: 1,
      refetchOnWindowFocus: false,
    },
  },
});
```

### Query Key Factory

Consistent query key management for cache invalidation:

```typescript
export const queryKeys = {
  runs: {
    all: ['runs'] as const,
    lists: () => [...queryKeys.runs.all, 'list'] as const,
    list: (params: Record<string, unknown>) => [...queryKeys.runs.lists(), params] as const,
    details: () => [...queryKeys.runs.all, 'detail'] as const,
    detail: (id: string) => [...queryKeys.runs.details(), id] as const,
  },
  receipts: {
    /* similar structure */
  },
  stats: {
    /* similar structure */
  },
  credits: {
    /* similar structure */
  },
  tenants: {
    /* similar structure */
  },
};
```

### Hook Organization

All React Query hooks are organized by domain in `apps/web/src/features/console/hooks/`:

| File              | Purpose                              |
| ----------------- | ------------------------------------ |
| `use-runs.ts`     | Run listing, detail, SSE integration |
| `use-stats.ts`    | Dashboard statistics                 |
| `use-receipts.ts` | Receipt listing and detail           |
| `use-credits.ts`  | Credit balance and checkout          |
| `use-billing.ts`  | Usage history and summary            |
| `use-builder.ts`  | Builder earnings and Connect         |
| `use-installs.ts` | Install management and pricing       |

### Example Hook Pattern

```typescript
export function useRuns(params: UseRunsParams = {}, options: UseRunsOptions = {}) {
  const { getToken } = useAuth();
  const { currentTenant } = useAuthStore();
  const tenantId = currentTenant?.id;

  return useQuery<ListRunsResponse, Error>({
    queryKey: queryKeys.runs.list({ tenantId, ...params }),
    queryFn: async () => {
      const token = await getToken();
      if (!token) throw new Error('Not authenticated');
      return listRuns({ tenantId: tenantId!, ...params }, token);
    },
    enabled: !!tenantId && options.enabled !== false,
    staleTime: 30 * 1000,
    refetchInterval: options.refetchInterval,
  });
}
```

### SSE Integration

Runs with active SSE connections use a dynamic refetch interval:

```typescript
export function useActiveRun(runId: string | undefined) {
  return useQuery({
    queryKey: queryKeys.runs.detail(runId ?? ''),
    refetchInterval: (query) => {
      const status = query.state.data?.status;
      if (!status) return false;
      // Poll every 2s while run is active
      return ['pending', 'running'].includes(status) ? 2000 : false;
    },
  });
}
```

### Invalidation Patterns

Hooks export invalidation helpers for manual cache control:

```typescript
export function useInvalidateRuns() {
  const queryClient = useQueryClient();

  return {
    invalidateAll: () => {
      queryClient.invalidateQueries({ queryKey: queryKeys.runs.all });
    },
    invalidateLists: () => {
      queryClient.invalidateQueries({ queryKey: queryKeys.runs.lists() });
    },
    invalidateRun: (runId: string) => {
      queryClient.invalidateQueries({ queryKey: queryKeys.runs.detail(runId) });
    },
  };
}
```

---

## 6. Application Providers

All global providers are centralized in `src/components/providers.tsx` to ensure consistent initialization order and avoid prop drilling.

### Provider Hierarchy

```tsx
<ErrorBoundary>
  <ClerkProvider>
    <ThemeProvider attribute="class" defaultTheme="system" enableSystem disableTransitionOnChange>
      <QueryClientProvider client={queryClient}>
        <CommandMenuProvider>
          {children}
          <Toaster />
        </CommandMenuProvider>
      </QueryClientProvider>
    </ThemeProvider>
  </ClerkProvider>
</ErrorBoundary>
```

### Provider Responsibilities

| Provider              | Package                 | Purpose                                          |
| --------------------- | ----------------------- | ------------------------------------------------ |
| `ErrorBoundary`       | Local                   | Catches unhandled React errors with fallback UI  |
| `ClerkProvider`       | `@clerk/nextjs`         | Authentication context, session management       |
| `ThemeProvider`       | `next-themes`           | Light/dark mode with system preference detection |
| `QueryClientProvider` | `@tanstack/react-query` | Server state caching, background refetching      |
| `CommandMenuProvider` | Local                   | ⌘K command palette state                         |
| `Toaster`             | `sonner`                | Toast notification rendering                     |

### Usage

The `Providers` component wraps the entire application in `app/layout.tsx`:

```tsx
// app/layout.tsx
import { Providers } from '@/components/providers';

export default function RootLayout({ children }) {
  return (
    <html lang="en" suppressHydrationWarning>
      <body>
        <Providers>{children}</Providers>
      </body>
    </html>
  );
}
```

---

## 7. Error Handling

### Global Error Boundary

Located at `src/components/error-boundary.tsx`, the global error boundary:

- Catches unhandled React errors anywhere in the component tree
- Displays a user-friendly fallback UI with reload option
- Logs errors to console (Sentry integration planned)
- Prevents full-page crashes

```tsx
class ErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return { hasError: true, error };
  }

  componentDidCatch(error: Error, errorInfo: ErrorInfo) {
    console.error('Uncaught error:', error, errorInfo);
    this.props.onError?.(error, errorInfo);
    // TODO: Log to Sentry
  }

  render() {
    if (this.state.hasError) {
      return this.props.fallback || <DefaultErrorFallback error={this.state.error} />;
    }
    return this.props.children;
  }
}
```

### Feature Error Boundary

For isolated error handling within features, use `FeatureErrorBoundary`:

```tsx
import { FeatureErrorBoundary } from '@/components/error-boundary';

<FeatureErrorBoundary featureName="Runs List">
  <RunsTable />
</FeatureErrorBoundary>;
```

This shows a feature-specific error message without crashing the entire page.

### Error Handling Strategy

| Layer   | Handler                      | Fallback                    |
| ------- | ---------------------------- | --------------------------- |
| Global  | `ErrorBoundary` in Providers | Full-page error with reload |
| Feature | `FeatureErrorBoundary`       | Inline error with retry     |
| API     | `react-query` error state    | Toast notification          |
| Form    | `react-hook-form`            | Field-level error messages  |

---

## 8. Console Layout & Shell

The Console uses a shell layout providing consistent navigation and structure across all authenticated pages.

### Layout Structure

```
┌─────────────────────────────────────────────────────────────┐
│ Sidebar (collapsible)  │  Header                            │
│ ┌───────────────────┐  │  ┌─────────────────────────────────┐
│ │ Logo              │  │  │ Breadcrumb                      │
│ │                   │  │  └─────────────────────────────────┘
│ │ Navigation        │  │  ┌─────────────────────────────────┐
│ │ - Dashboard       │  │  │                                 │
│ │ - Helpers         │  │  │  PageShell                      │
│ │ - Runs            │  │  │    └── Page Content             │
│ │ - Receipts        │  │  │                                 │
│ │ - Settings        │  │  │                                 │
│ │                   │  │  │                                 │
│ │ Footer            │  │  │                                 │
│ └───────────────────┘  │  └─────────────────────────────────┘
└─────────────────────────────────────────────────────────────┘
```

### Components

| Component       | Location                                    | Purpose                      |
| --------------- | ------------------------------------------- | ---------------------------- |
| `ConsoleLayout` | `src/components/console/console-layout.tsx` | Shell wrapper with sidebar   |
| `Sidebar`       | `@temir/ui`                                 | Collapsible navigation panel |
| `SidebarNav`    | `@temir/ui`                                 | Navigation links with icons  |
| `Breadcrumb`    | `@temir/ui`                                 | Route-based breadcrumb trail |
| `PageShell`     | `@temir/ui`                                 | Consistent content padding   |
| `CommandMenu`   | `@temir/ui`                                 | ⌘K quick navigation          |

### Console Navigation Items

```typescript
const consoleNavItems = [
  { href: '/console', label: 'Dashboard', icon: LayoutDashboard },
  { href: '/console/helpers', label: 'Helpers', icon: Bot },
  { href: '/console/runs', label: 'Runs', icon: Play },
  { href: '/console/receipts', label: 'Receipts', icon: Receipt },
  { href: '/console/billing', label: 'Billing', icon: CreditCard },
  { href: '/console/settings', label: 'Settings', icon: Settings },
];
```

### Command Menu (⌘K)

The command palette provides quick navigation and actions:

- **Navigation**: Jump to any console page
- **Actions**: Create helper, start run, view receipts
- **Search**: Find helpers, runs, receipts by ID

Keyboard shortcut: `⌘K` (Mac) / `Ctrl+K` (Windows/Linux)

---

## 9. Console Pages

### Dashboard (`/console`)

Overview page with key metrics and recent activity:

- **Stats Cards**: Total revenue, active helpers, runs today, success rate
- **Recent Runs**: Last 5 runs with status badges
- **Quick Actions**: Create helper, view all runs

### Runs List (`/console/runs`)

Paginated data table of all runs:

- **Columns**: Run ID, Helper, Status, Cost, Date
- **Features**: Sorting, filtering, search, pagination
- **Actions**: View details, re-run, export

### Run Details (`/console/runs/[runId]`)

Detailed view of a single run:

- **Status**: Current status with timeline
- **Inputs/Outputs**: Collapsible JSON viewers
- **Events**: SSE event timeline
- **Receipt**: Link to receipt viewer

### Receipts (`/console/receipts`)

List of all receipts with download options.

---

## 10. Development Tooling

### Storybook (`packages/ui`)

We use **Storybook** for developing and documenting shared UI components in isolation.

- **Location**: `packages/ui/.storybook`
- **Run**: `pnpm --filter @temir/ui storybook`
- **Access**: `http://localhost:6006`
- **Purpose**: Develop, test, and document UI components without running the full Next.js application

See `packages/ui/README.md` and `docs/local-development.md` for detailed Storybook usage.

---

## 11. Design System Integration

The web application consumes the `@temir/ui` design system package. See [design-system.md](./design-system.md) for complete component documentation.

### Key Integration Points

1. **Global Styles**: `app/globals.css` imports design tokens from `@temir/ui`
2. **Tailwind Config**: Extends `@temir/ui/tailwind.config.ts`
3. **Component Imports**: All UI components from `@temir/ui`
4. **Theme Provider**: Uses `ThemeProvider` from `@temir/ui`

### Import Pattern

```tsx
// ✅ Correct: Import from @temir/ui
import { Button, Card, DataTable, toast } from '@temir/ui';

// ❌ Avoid: Creating local UI components
import { Button } from '@/components/ui/button';
```
