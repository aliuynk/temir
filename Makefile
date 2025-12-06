SHELL := /bin/sh

# ═══════════════════════════════════════════════════════════════════════════════
# Agent Commons - Development Commands
# ═══════════════════════════════════════════════════════════════════════════════

.PHONY: \
	bootstrap install build \
	dev dev-api dev-web dev-worker \
	lint format format-check typecheck \
	test test-web test-api test-e2e \
	ci clean \
	infra-up infra-down infra-logs \
	migrate migrate-control migrate-ledger \
	migrate-info migrate-info-control migrate-info-ledger \
	migrate-clean db-reset \
	seed-console seed-hosted \
	generate temporal-search-attrs export-schemas

# ─────────────────────────────────────────────────────────────────────────────
# Setup & Build
# ─────────────────────────────────────────────────────────────────────────────

bootstrap:
	@corepack enable && corepack prepare pnpm@10.22.0 --activate
	@pnpm install

install:
	@pnpm install

build:
	@pnpm build

# ─────────────────────────────────────────────────────────────────────────────
# Development
# ─────────────────────────────────────────────────────────────────────────────

dev:
	@pnpm dev

dev-api:
	@pnpm --filter @ac/api dev

dev-web:
	@pnpm --filter @ac/web dev

dev-worker:
	@pnpm --filter @ac/temporal-worker dev

# ─────────────────────────────────────────────────────────────────────────────
# Code Quality
# ─────────────────────────────────────────────────────────────────────────────

lint:
	@pnpm lint

typecheck:
	@pnpm typecheck

format:
	@pnpm format

format-check:
	@pnpm exec prettier --check .

test:
	@pnpm test

test-web:
	@pnpm --filter @ac/web test

test-api:
	@pnpm --filter @ac/api test

test-e2e:
	@pnpm --filter @ac/api test:e2e

ci:
	@pnpm run ci:check

clean:
	@pnpm clean

# ─────────────────────────────────────────────────────────────────────────────
# Infrastructure
# ─────────────────────────────────────────────────────────────────────────────

infra-up:
	@docker compose up -d

infra-down:
	@docker compose down

infra-logs:
	@docker compose logs -f

# ─────────────────────────────────────────────────────────────────────────────
# Database Migrations
# ─────────────────────────────────────────────────────────────────────────────
#
# Agent Commons uses TWO SEPARATE databases:
#   - ac_control (port 5432): Operational data
#   - ac_ledger  (port 5433): Financial ledger (append-only)
#
# Run `make migrate` to apply migrations to both databases.
# ─────────────────────────────────────────────────────────────────────────────

# Migrate both databases
migrate: migrate-control migrate-ledger
	@echo "✅ All migrations applied successfully"

# Migrate Control database
migrate-control:
	@echo "🔄 Migrating Control database (ac_control)..."
	@docker run --rm --network host \
		-v $(PWD)/db/migrations/control:/flyway/sql \
		flyway/flyway:11 \
		-locations=filesystem:/flyway/sql \
		-url=jdbc:postgresql://localhost:5432/ac_control \
		-user=ac_control_user \
		-password=ac_control_pass \
		-connectRetries=10 \
		migrate

# Migrate Ledger database
migrate-ledger:
	@echo "🔄 Migrating Ledger database (ac_ledger)..."
	@docker run --rm --network host \
		-v $(PWD)/db/migrations/ledger:/flyway/sql \
		flyway/flyway:11 \
		-locations=filesystem:/flyway/sql \
		-url=jdbc:postgresql://localhost:5433/ac_ledger \
		-user=ac_ledger_user \
		-password=ac_ledger_pass \
		-connectRetries=10 \
		migrate

# Show migration status
migrate-info: migrate-info-control migrate-info-ledger

migrate-info-control:
	@echo "📋 Control database migration status:"
	@docker run --rm --network host \
		-v $(PWD)/db/migrations/control:/flyway/sql \
		flyway/flyway:11 \
		-locations=filesystem:/flyway/sql \
		-url=jdbc:postgresql://localhost:5432/ac_control \
		-user=ac_control_user \
		-password=ac_control_pass \
		-connectRetries=10 \
		info

migrate-info-ledger:
	@echo "📋 Ledger database migration status:"
	@docker run --rm --network host \
		-v $(PWD)/db/migrations/ledger:/flyway/sql \
		flyway/flyway:11 \
		-locations=filesystem:/flyway/sql \
		-url=jdbc:postgresql://localhost:5433/ac_ledger \
		-user=ac_ledger_user \
		-password=ac_ledger_pass \
		-connectRetries=10 \
		info

# Clean both databases (DANGER: drops all objects)
migrate-clean:
	@echo "⚠️  WARNING: This will DROP ALL OBJECTS in both databases!"
	@read -p "Type 'clean' to confirm: " CONFIRM && \
	if [ "$$CONFIRM" = "clean" ]; then \
		docker run --rm --network host \
			-v $(PWD)/db/migrations/control:/flyway/sql \
			flyway/flyway:11 \
			-locations=filesystem:/flyway/sql \
			-url=jdbc:postgresql://localhost:5432/ac_control \
			-user=ac_control_user \
			-password=ac_control_pass \
			-cleanDisabled=false \
			-connectRetries=10 \
			clean && \
		docker run --rm --network host \
			-v $(PWD)/db/migrations/ledger:/flyway/sql \
			flyway/flyway:11 \
			-locations=filesystem:/flyway/sql \
			-url=jdbc:postgresql://localhost:5433/ac_ledger \
			-user=ac_ledger_user \
			-password=ac_ledger_pass \
			-cleanDisabled=false \
			-connectRetries=10 \
			clean && \
		echo "✅ Both databases cleaned"; \
	else \
		echo "Aborted."; \
	fi

# Full reset: clean, migrate, seed
db-reset:
	@echo "⚠️  WARNING: db-reset will DROP and RECREATE all objects in both databases."
	@read -p "Type 'reset' to continue: " CONFIRM && \
	if [ "$$CONFIRM" = "reset" ]; then \
		$(MAKE) migrate-clean && \
		$(MAKE) migrate && \
		$(MAKE) seed-console && \
		$(MAKE) seed-hosted && \
		echo "✅ Database reset complete"; \
	else \
		echo "Aborted."; \
	fi

# ─────────────────────────────────────────────────────────────────────────────
# Seed Data
# ─────────────────────────────────────────────────────────────────────────────

seed-console:
	@echo "🌱 Seeding console demo data..."
	@docker exec -i ac-postgres-control psql -U ac_control_user -d ac_control < db/seeds/console-demo.sql

seed-hosted:
	@echo "🌱 Seeding hosted demo data..."
	@docker exec -i ac-postgres-control psql -U ac_control_user -d ac_control < db/seeds/hosted-demo.sql

# ─────────────────────────────────────────────────────────────────────────────
# Code Generation
# ─────────────────────────────────────────────────────────────────────────────

generate:
	@echo "Generating Go API client..."
	@oapi-codegen -package api -generate types,client,gin -o apps/host-agent/pkg/api/api.gen.go openapi/openapi.yaml

temporal-search-attrs:
	@chmod +x scripts/register-temporal-search-attributes.sh
	@./scripts/register-temporal-search-attributes.sh

export-schemas:
	@pnpm --filter @ac/schemas export:json-schema
