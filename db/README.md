# Temir Database Architecture

**Status**: Active  
**Owner**: Platform / Infrastructure

---

## Overview

Temir uses a **two-database architecture** to separate operational data from financial data:

| Database          | Purpose                                         | Port (Local) | Connection Pool |
| ----------------- | ----------------------------------------------- | ------------ | --------------- |
| **temir_control** | Operational data (tenants, helpers, runs, etc.) | 5432         | 20 max          |
| **temir_ledger**  | Append-only financial ledger                    | 5433         | 10 max          |

### Why Two Databases?

1. **Data Isolation**: Financial data is protected from accidental schema changes by application code
2. **Access Control**: Stricter privileges and monitoring on the ledger database
3. **Independent Scaling**: Each database can be scaled, backed up, or replicated independently
4. **Compliance**: Easier audit trails and SOC 2/HIPAA compliance for financial data

---

## Directory Structure

```
db/
├── migrations/
│   ├── control/        # Control database migrations
│   │   ├── V1__init.sql
│   │   ├── V2__hosted_apps.sql
│   │   ├── V3__runs_and_events.sql
│   │   └── ...
│   └── ledger/         # Ledger database migrations
│       ├── V1__init.sql
│       ├── V2__balances.sql
│       └── V3__audit.sql
├── seeds/
│   ├── console-demo.sql   # Demo data for control DB
│   └── hosted-demo.sql    # Hosted app demo data
└── README.md
```

---

## Quick Start

### Start Infrastructure

```bash
# Start both PostgreSQL databases + Temporal
make infra-up
```

This starts:

- `temir-postgres-control` on port 5432
- `temir-postgres-ledger` on port 5433
- Temporal on port 7233

### Run Migrations

```bash
# Migrate both databases
make migrate

# Or migrate individually
make migrate-control
make migrate-ledger

# Check migration status
make migrate-info
```

### Seed Demo Data

```bash
# Seed console demo data (control DB)
make seed-console

# Seed hosted app demo data (control DB)
make seed-hosted
```

### Full Reset

```bash
# Drop and recreate all objects, then seed
make db-reset
```

---

## Connection Details

### Local Development

| Database      | URL                            | User               | Password           |
| ------------- | ------------------------------ | ------------------ | ------------------ |
| temir_control | `localhost:5432/temir_control` | temir_control_user | temir_control_pass |
| temir_ledger  | `localhost:5433/temir_ledger`  | temir_ledger_user  | temir_ledger_pass  |

### Connection Strings

```bash
# Control Database
CONTROL_DB_URL=postgres://temir_control_user:temir_control_pass@localhost:5432/temir_control

# Ledger Database
LEDGER_DB_URL=postgres://temir_ledger_user:temir_ledger_pass@localhost:5433/temir_ledger
```

### Docker Compose Services

```yaml
postgres-control:
  port: 5432
  database: temir_control

postgres-ledger:
  port: 5433
  database: temir_ledger
```

---

## Schema Design

### Control Database (temir_control)

Operational data for the platform control plane:

| Table                 | Description                |
| --------------------- | -------------------------- |
| `tenants`             | Multi-tenant organizations |
| `helpers`             | Helper definitions         |
| `helper_versions`     | Versioned manifests        |
| `installs`            | Helper installations       |
| `runs`                | Execution records          |
| `run_events`          | Status transitions (SSE)   |
| `receipts`            | Signed execution receipts  |
| `user_tenants`        | User-tenant membership     |
| `slack_installations` | Slack OAuth tokens         |
| `stripe_customers`    | Stripe customer links      |
| `hosts`               | Execution host registry    |

### Ledger Database (temir_ledger)

Append-only double-entry financial ledger:

| Table                            | Description                     |
| -------------------------------- | ------------------------------- |
| `app_ledger.ledger_accounts`     | Chart of accounts               |
| `app_ledger.ledger_entries`      | Transaction entries (immutable) |
| `app_ledger.ledger_audit_log`    | Audit trail                     |
| `app_ledger.balance_checkpoints` | Periodic snapshots              |

Views:

- `app_ledger.ledger_account_balances` (materialized) - Pre-aggregated balances
- `app_ledger.vw_tenant_balances` - User credit balances
- `app_ledger.vw_hosting_balances` - Builder hosting credits
- `app_ledger.vw_publisher_earnings` - Publisher pending earnings

---

## Runtime Data Access

### Control Database

- Uses **Kysely** for type-safe queries
- Access via `ControlDbService`
- Repository pattern per domain (helpers, installs, runs)

```typescript
// Inject Kysely client
constructor(
  @Inject(CONTROL_DB_KYSELY)
  private readonly db: Kysely<AppControlDatabase>
) {}

// Type-safe queries
const helper = await this.db
  .selectFrom('helpers')
  .where('helper_id', '=', helperId)
  .selectAll()
  .executeTakeFirst();
```

### Ledger Database

- **Raw SQL only** - No ORM to prevent accidental mutations
- Access via `LedgerDbService`
- All operations in transactions with idempotency keys
- All runtime queries must be schema-qualified to `app_ledger.*`

```typescript
// Inject ledger service
constructor(private readonly ledgerDb: LedgerDbService) {}

// Execute in transaction
await this.ledgerDb.runInTransaction(async (client) => {
  await client.query(`
    INSERT INTO ledger_entries (account_id, direction, minor, currency, idempotency_key)
    VALUES ($1, $2, $3, $4, $5)
  `, [accountId, 'credit', amount, 'USD', idempotencyKey]);
});
```

---

## Migrations

### Naming Convention

```
V{N}__{description}.sql

Examples:
V1__init.sql
V2__hosted_apps.sql
V3__runs_and_events.sql
```

### Creating New Migrations

1. **Control database**: Create `db/migrations/control/V{N}__{name}.sql`
2. **Ledger database**: Create `db/migrations/ledger/V{N}__{name}.sql`
3. Run `make migrate`

### Migration Commands

```bash
# Apply all migrations
make migrate

# Apply control only
make migrate-control

# Apply ledger only
make migrate-ledger

# Show migration status
make migrate-info

# Clean and recreate (DANGER)
make migrate-clean
```

---

## Production Considerations

### Separate Database Instances

In production, use separate RDS/Cloud SQL instances:

```bash
# Control: Primary application database
CONTROL_DB_URL=postgres://user:pass@control-db.xxx.us-east-1.rds.amazonaws.com:5432/temir_control

# Ledger: Separate instance with stricter controls
LEDGER_DB_URL=postgres://user:pass@ledger-db.xxx.us-east-1.rds.amazonaws.com:5432/temir_ledger
```

### Connection Pooling

- Use RDS Proxy or PgBouncer
- Control: Higher pool (20-50 connections)
- Ledger: Lower pool (10-25 connections)

### SSL Configuration

```bash
CONTROL_DB_SSL=true
CONTROL_DB_SSL_REJECT_UNAUTHORIZED=true
CONTROL_DB_SSL_CA=/path/to/rds-ca.pem

LEDGER_DB_SSL=true
LEDGER_DB_SSL_REJECT_UNAUTHORIZED=true
LEDGER_DB_SSL_CA=/path/to/rds-ca.pem
```

### Backup Strategy

| Database      | Backup Frequency        | Retention                 |
| ------------- | ----------------------- | ------------------------- |
| temir_control | Daily + continuous WAL  | 30 days                   |
| temir_ledger  | Hourly + continuous WAL | 90 days + yearly archives |

---

## Troubleshooting

### Connection Issues

```bash
# Test control database
psql -h localhost -p 5432 -U temir_control_user -d temir_control -c "SELECT 1"

# Test ledger database
psql -h localhost -p 5433 -U temir_ledger_user -d temir_ledger -c "SELECT 1"
```

### Migration Conflicts

```bash
# Check migration history
make migrate-info

# If stuck, baseline and re-migrate (DANGER)
docker run --rm --network host \
  -v $(PWD)/db/migrations/control:/flyway/sql \
  flyway/flyway:11 \
  -url=jdbc:postgresql://localhost:5432/temir_control \
  -user=temir_control_user -password=temir_control_pass \
  -baselineOnMigrate=true migrate
```

### View Materialized Balances

```sql
-- Refresh balances (call periodically via cron/Temporal)
SELECT refresh_ledger_account_balances();

-- Check a tenant's balance
SELECT * FROM vw_tenant_balances WHERE tenant_id = 'demo-tenant';
```

---

## Changelog

| Date       | Change                                                             |
| ---------- | ------------------------------------------------------------------ |
| 2024-12-06 | Migrated from single DB with two schemas to two separate databases |
| -          | Added SSL configuration support                                    |
| -          | Enhanced connection pooling options                                |
| -          | Added ledger immutability triggers                                 |
