# Web UI Architecture

## Overview
The `apps/web` application is a Next.js 16 project that serves two distinct "surfaces" for different user personas:

1.  **Marketplace (Public)**: The public-facing App Store for AI helpers.
2.  **Console (Private)**: The authenticated dashboard for Builders and Admins.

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
│   └── console/         # Console specific logic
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

## 3. Development Tooling

### Storybook (`packages/ui`)
We use **Storybook** for developing and documenting shared UI components in isolation.

- **Location**: `packages/ui/.storybook`
- **Run**: `pnpm --filter @ac/ui storybook`
- **Access**: `http://localhost:6006`
- **Purpose**: Develop, test, and document UI components without running the full Next.js application

See `packages/ui/README.md` and `docs/local-development.md` for detailed Storybook usage.
