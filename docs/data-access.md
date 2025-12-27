Status: Active
Owner: API

# Data Access Strategy (API)

This document captures how the API talks to Postgres, and the guardrails we use to keep
receipts and money flows trustworthy over time.

The short version:

- **Flyway owns the schema.** All DDL lives in `db/migrations` and is applied via `make migrate`.
- **Control-plane DB (`app_control`) uses Kysely as a typed query builder on top of `pg`.**
- **Ledger DB (`app_ledger`) uses explicit SQL via `pg` only. No ORM, no query builder.**

## Databases & Migrations

- **Logical databases**
  - `app_control`: tenants, helpers, manifests, installs, runs, hosted apps, etc.
  - `app_ledger`: double-entry ledger entries, accounts, payouts.
- **Migrations**
  - Managed exclusively by **Flyway**, see `db/README.md` and `db/migrations/*.sql`.
  - New tables/columns/indexes are introduced **only** via SQL migration files.
  - No library (Kysely, Prisma, TypeORM, etc.) is allowed to auto-generate or apply migrations.

## Control Plane (`app_control`) — Kysely + Repositories

Runtime access to `app_control` is implemented in `apps/api` as:

- `pg.Pool` created in `DatabaseModule` using `CONTROL_DB_POOL`.
- A typed Kysely client:
  - `AppControlDatabase` in `apps/api/src/database/control-db.types.ts` models the core tables we touch.
  - `DatabaseModule` provides a singleton `Kysely<AppControlDatabase>` under the DI token `CONTROL_DB_KYSELY`
    using the `PostgresDialect` and the same `pg` pool.

- **Domain repositories** in `apps/api/src/modules/**/repositories` use this client:
  - `HelpersRepository` (`helper_versions` table)
  - `InstallsRepository` (`installs` table)
  - `RunsRepository` (`runs` and `run_events` tables)

### Query Pattern

- Always use the `app_control` schema explicitly:
  - Repositories call `db.withSchema('app_control')` and then operate on unqualified table names:
    `selectFrom('runs')`, `insertInto('run_events')`, etc.

- Transactions are controlled at the service layer:
  - Inject `Kysely<AppControlDatabase>` via `@Inject(CONTROL_DB_KYSELY)` into services.
  - Start transactions with:

    ```ts
    const result = await db.transaction().execute(async (tx) => {
      // pass tx into repositories
    });
    ```

  - Repository methods accept either the root `Kysely<AppControlDatabase>` or a
    `Transaction<AppControlDatabase>` and perform all reads/writes through that handle.

- **Example:** `RunsService` uses a Kysely transaction to:
  - Insert a row into `app_control.runs`.
  - Append an entry into `app_control.run_events`.
  - Commit or roll back both as a unit.

### Escape Hatch: `ControlDbService`

- `ControlDbService` still exists as a thin wrapper over `pg.Pool` with:
  - `query(sql, params)` for direct SQL.
  - `runInTransaction(handler)` for low-level transactional work.
- It is **not** used by the current runs/helpers/installs paths and should be treated as an
  escape hatch for rare cases where:
  - We need a one-off manual query, or
  - Kysely cannot express a particular SQL construct cleanly.
- New control-plane code should **default to Kysely + repositories** instead of `ControlDbService`.

## Ledger (`app_ledger`) — Explicit SQL Only

Ledger writes are sensitive and must stay extremely predictable and auditable.

- Runtime access:
  - `LedgerDbService` in `apps/api/src/database/ledger-db.service.ts` wraps a dedicated `pg.Pool`
    for the `app_ledger` database (`LEDGER_DB_URL`).
  - It exposes `query` and `runInTransaction` over raw SQL.
- Ledger posting:
  - `LedgerService` in `apps/api/src/modules/ledger/ledger.service.ts`:
    - Validates postings using `LedgerPostingSchema` from `@temir/schemas`.
    - Performs inserts into `app_ledger.ledger_entries` with **explicit SQL**.
    - Uses `idempotency_key` to ensure replay-safe writes.
  - No Kysely or ORM is used for ledger access.

### Why No Query Builder for Ledger?

- The ledger is the core of the money trail; we want:
  - Total clarity on every SQL statement that touches it.
  - Minimal abstraction between business logic and the actual statements being executed.
  - Easy correlation between SQL in code and the Flyway migrations that define constraints/indexes.
- If we need more helpers here in the future, they should be **small utility functions** or stored
  procedures, not an ORM or a high-level mapper.

## No ORM Policy

To avoid accidental schema drift and behavior ambiguity:

- **Not allowed:**
  - Prisma, TypeORM, Sequelize, or any other ORM that:
    - Owns or generates migrations.
    - Performs implicit schema synchronization.
    - Hides SQL behind heavy object mapping.
- **Allowed:**
  - Flyway SQL migrations in `db/migrations` as the **only schema migration mechanism**.
  - `pg` for low-level access.
  - `kysely` as a **query builder only** for the `app_control` database.

If you add a new library that touches the database, document it here and make sure it does **not**
take over migrations or ledger writes.

## Extending the Model

When adding new tables or fields:

1. **Add a Flyway migration**
   - Create `db/migrations/V{N}__description.sql`.
   - Define tables under the correct schema (`app_control` or `app_ledger`).
2. **Update types for control-plane tables (if needed)**
   - Extend `AppControlDatabase` in `apps/api/src/database/control-db.types.ts`.
   - Add table interfaces and column types for the pieces the API actually touches.
3. **Add or extend repositories**
   - Create/modify repository classes in `apps/api/src/modules/**/repositories`.
   - Use the `CONTROL_DB_KYSELY` client with `withSchema('app_control')`.
4. **Keep ledger changes explicit**
   - For `app_ledger`, update migrations and adjust the SQL in `LedgerService` (or a dedicated
     ledger repository) directly.

This approach keeps our **schema explicit and migration-driven**, gives the control plane a
**type-safe, ergonomic query layer**, and keeps the **ledger path as transparent and auditable**
as a financial system demands.
