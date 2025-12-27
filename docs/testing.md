Status: Active
Owner: Platform / QA

# Testing Guide

This document outlines the testing strategy and commands for the Temir project. We employ a "Testing Pyramid" approach with Unit, Integration.

---

## 1. Web Application (`apps/web`)

### Unit & Integration Tests

We use **Vitest** and **React Testing Library** for fast, component-level testing.

- **Command**: `pnpm --filter @temir/web test`
- **Watch Mode**: `pnpm --filter @temir/web test:watch`
- **Location**: `*.spec.tsx` or `*.test.ts` files co-located with components

**What to test:**

- Utility functions (e.g., `cn`, formatters)
- UI Components (rendering, props, event handlers)
- Manifest-driven primitives (`ManifestForm`, `ResultsViewer`, runner shells)
- Custom Hooks (state logic), especially `use-run-engine`

---

## 2. API (`apps/api`)

### Unit & Integration Tests

We use **Jest** (standard for NestJS) for backend testing.

- **Command**: `pnpm --filter @temir/api test`
- **Watch Mode**: `pnpm --filter @temir/api test -- --watch`
- **Coverage**: `pnpm --filter @temir/api test -- --coverage`
- **Location**: `*.spec.ts` files co-located with source files

### Test Files

| File                         | Tests | Description                                                          |
| ---------------------------- | ----- | -------------------------------------------------------------------- |
| `policy.service.spec.ts`     | 29    | Price floor enforcement, trial/free/paid modes, surface restrictions |
| `run-ledger.builder.spec.ts` | 25    | Double-entry accounting, platform take, dependency splits            |
| `runs.service.spec.ts`       | ~30   | Full run lifecycle, status transitions, ledger recording             |
| `tenant.service.spec.ts`     | 13    | Tenant context, access control, member management                    |
| `tenant.guard.spec.ts`       | 8     | Guard behavior, tenant validation                                    |

### Test Patterns

**Mocking Repositories:**

```typescript
const module = await Test.createTestingModule({
  providers: [
    MyService,
    {
      provide: MyRepository,
      useValue: {
        findById: jest.fn().mockResolvedValue(mockData),
      },
    },
  ],
}).compile();
```

**Testing Transactions:**

```typescript
const mockTransaction = {
  execute: jest.fn().mockImplementation(async (fn) => fn(mockTx)),
};
mockControlDb = {
  transaction: jest.fn().mockReturnValue(mockTransaction),
} as unknown as jest.Mocked<Kysely<AppControlDatabase>>;
```

**Key Test Invariants:**

- Double-entry ledger: `sum(debits) === sum(credits)`
- Price floors: `chargedPrice >= enforcedMinMinor`
- Trial limits: Only apply when usage < limits AND time < until

---

## 3. Temporal Worker (`apps/temporal-worker`)

### Workflow Tests

Temporal workflows can be tested using the Temporal testing utilities:

```typescript
import { TestWorkflowEnvironment } from '@temporalio/testing';

describe('runOrchestratorWorkflow', () => {
  let testEnv: TestWorkflowEnvironment;

  beforeAll(async () => {
    testEnv = await TestWorkflowEnvironment.createLocal();
  });

  afterAll(async () => {
    await testEnv.teardown();
  });
});
```

---

## 4. Host Agent (`apps/host-agent`)

### Go Tests

- **Command**: `cd apps/host-agent && go test ./...`
- **Coverage**: `go test -cover ./...`
- **Race Detection**: `go test -race ./...`

---

## 5. Shared Packages

### schemas (`packages/schemas`)

```bash
pnpm --filter @temir/schemas test
```

### UI (`packages/ui`)

```bash
pnpm --filter @temir/ui test
```

### Visual Testing (Storybook)

```bash
pnpm --filter @temir/ui storybook
```

---

## 6. Running All Tests

```bash
# All unit tests
pnpm test

# With Turbo caching
pnpm turbo run test

# Specific package
pnpm --filter @temir/api test
```

---

## 7. CI/CD Integration

All tests are automatically run in GitHub Actions (`.github/workflows/ci.yml`):

| Job               | Tests                        |
| ----------------- | ---------------------------- |
| `test-api`        | Jest API tests with coverage |
| `test-web`        | Vitest web tests             |
| `test-packages`   | Package tests                |
| `test-host-agent` | Go tests with race detection |

### Test Requirements for PR Merge

1. All unit tests pass
2. Type checking passes
3. Linting passes
4. Schema validation passes

---

## 8. Writing New Tests

### File Naming

- Unit tests: `*.spec.ts` or `*.test.ts`

### Test Structure

```typescript
describe('ServiceName', () => {
  // Setup
  let service: ServiceName;

  beforeEach(async () => {
    // Create test module
  });

  describe('methodName', () => {
    it('should do expected behavior', async () => {
      // Arrange
      // Act
      // Assert
    });

    it('should handle edge case', async () => {
      // ...
    });
  });
});
```

### Best Practices

1. **Arrange-Act-Assert** pattern
2. **One assertion per test** where practical
3. **Mock external dependencies** (DB, HTTP, etc.)
4. **Test edge cases** (null, undefined, empty, boundary values)
5. **Test error paths** (exceptions, validation failures)
6. **Use factories** for complex test data
7. **Isolate tests** - no shared mutable state
