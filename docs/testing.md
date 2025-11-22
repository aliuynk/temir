Status: Active
Owner: Platform / QA

# Testing Guide

This document outlines the testing strategy and commands for the AgentCommons project. We employ a "Testing Pyramid" approach with Unit, Integration, and End-to-End (E2E) tests.

## 1. Web Application (`apps/web`)

### Unit & Integration Tests
We use **Vitest** and **React Testing Library** for fast, component-level testing.

- **Command**: `pnpm --filter @ac/web test`
- **Watch Mode**: `pnpm --filter @ac/web test:watch`
- **Location**: `*.spec.tsx` or `*.test.ts` files co-located with components (unit/integration only; Playwright e2e specs live under `apps/web/e2e/` and are run separately).

**What to test:**
- Utility functions (e.g., `cn`, formatters).
- UI Components (rendering, props, event handlers). This includes manifest-driven primitives such as `ManifestForm`, `ResultsViewer`, and runner shell components.
- Custom Hooks (state logic), especially shared lifecycle hooks like `use-run-engine` that are used across Console/Hosted/Embed.

### End-to-End (E2E) Tests
We use **Playwright** to verify critical user flows in a real browser environment.

- **Command**: `pnpm --filter @ac/web test:e2e`
- **Configuration**: `apps/web/playwright.config.ts`
- **Location**: `apps/web/e2e/`

**What to test:**
- Critical paths (Login, Marketplace Browse, Helper Execution).
- Cross-page navigation.
- Real browser interactions.

## 2. API (`apps/api`)

### Unit & Integration Tests
We use **Jest** (standard for NestJS) for backend testing.

- **Command**: `pnpm --filter @ac/api test`
- **Location**: `*.spec.ts` files.

**What to test:**
- Services (business logic).
- Controllers (request/response mapping).
- Database interactions (using integration test setup).

## 3. Shared UI (`packages/ui`)

### Unit Tests
- **Command**: `pnpm --filter @ac/ui test`
- **Purpose**: Verify logic in shared utilities and complex UI components.

### Visual Testing (Storybook)
- **Command**: `pnpm --filter @ac/ui storybook`
- **Purpose**: Develop and verify UI components in isolation.

## CI/CD Integration
All tests are automatically run in our GitHub Actions workflow (`.github/workflows/ci.yml`) on every push to `main` and pull requests.
