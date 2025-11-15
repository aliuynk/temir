Database layout for Agent Commons.

- app_control: catalog, installs, policies, hosts, users
- app_ledger: double-entry ledger_entries, ledger_accounts, payouts

Migrations are managed with Flyway (via Docker).

Folder layout:

- `db/migrations/` — versioned SQL files named `V{N}__description.sql`
  - `V1__control_init.sql`
  - `V2__hosted_apps.sql`
  - `V3__ledger_init.sql` (includes `CREATE EXTENSION IF NOT EXISTS pgcrypto;`)

Commands (run from repo root; requires Docker Desktop and Postgres running via docker-compose):

```bash
# Apply migrations
make migrate

# Show migration status
make migrate_info

# If your DB already has objects and you want to start tracking with Flyway
make migrate_baseline

# Danger: Drop all objects in the 'postgres' database
make migrate_clean
```

Flyway connects to Postgres at `jdbc:postgresql://host.docker.internal:5432/postgres`
with `user=postgres` and `password=postgres`. This matches the `docker-compose.yml`
defaults that expose Postgres on your host at port 5432.

Runtime data access is handled in `apps/api`:

- `app_control` uses a typed Kysely client (`CONTROL_DB_KYSELY`) on top of `pg.Pool` plus
  repository classes per domain (helpers, installs, runs). Schema is still owned
  entirely by these Flyway migrations.
- `app_ledger` is accessed only via explicit SQL in `LedgerService` using `LedgerDbService`
  (`pg.Pool` and transactions). No ORM or query builder is allowed to touch ledger tables.

For details see `docs/data-access.md`.

## Seeding demo data

Run `make seed-console` (after Postgres is running locally) to insert a demo tenant/helper/install that the Console Runner can use for the n8n vertical slice. The seed is idempotent and safe to run multiple times.
