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

