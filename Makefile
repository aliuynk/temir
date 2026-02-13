SHELL := /bin/bash

# ═══════════════════════════════════════════════════════════════════════════════
# Temir - Development Commands
# ═══════════════════════════════════════════════════════════════════════════════
#
# Usage:
#   make bootstrap      # First-time setup
#   make infra-up       # Start infrastructure (databases, Temporal, etc.)
#   make migrate        # Run database migrations
#   make dev            # Start local development servers
#
# ═══════════════════════════════════════════════════════════════════════════════

.PHONY: \
	bootstrap install build \
	dev dev-api dev-web dev-worker \
	lint format format-check typecheck \
	test test-web test-api test-e2e \
	ci clean \
	infra-up infra-down infra-logs infra-reset \
	k8-local-init k8-local-up k8-local-down k8-local-destroy k8-local-deploy k8-local-status k8-local-raise \
	docker-build docker-build-api docker-build-web docker-build-all \
	migrate migrate-control migrate-ledger \
	migrate-info migrate-info-control migrate-info-ledger \
	migrate-clean db-reset \
	seed-console seed-console-k8-local seed-hosted \
	generate temporal-search-attrs export-schemas

# ─────────────────────────────────────────────────────────────────────────────
# Setup & Build
# ─────────────────────────────────────────────────────────────────────────────

bootstrap:
	@echo "🚀 Bootstrapping Temir..."
	@corepack enable && corepack prepare pnpm@10.22.0 --activate
	@pnpm install
	@echo "✅ Bootstrap complete. Run 'make infra-up && make migrate' to start."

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
	@pnpm turbo run build --filter='./packages/*'
	@pnpm --filter @temir/api dev

dev-web:
	@pnpm --filter @temir/web dev

dev-worker:
	@pnpm turbo run build --filter='./packages/*'
	@pnpm --filter @temir/temporal-worker dev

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
	@pnpm --filter @temir/web test

test-api:
	@pnpm --filter @temir/api test

test-e2e:
	@pnpm --filter @temir/api test:e2e

ci:
	@pnpm run ci:check

clean:
	@pnpm clean

# ─────────────────────────────────────────────────────────────────────────────
# Infrastructure (Docker Compose)
# ─────────────────────────────────────────────────────────────────────────────
# Default: Start core infrastructure (databases, Temporal, MinIO)
# Use --profile services to also start containerized API, proxies, etc.

infra-up:
	@echo "🐳 Starting infrastructure..."
	@docker compose up -d
	@echo "✅ Infrastructure started. Run 'make migrate' to apply migrations."

infra-down:
	@docker compose down

infra-logs:
	@docker compose logs -f

infra-reset:
	@echo "⚠️  This will delete all local data (databases, volumes)."
	@read -p "Type 'reset' to confirm: " CONFIRM && \
	if [ "$$CONFIRM" = "reset" ]; then \
		docker compose down -v && \
		echo "✅ Infrastructure reset. Run 'make infra-up && make migrate' to restart."; \
	else \
		echo "Aborted."; \
	fi

# Start with containerized services (for testing Docker builds)
infra-services:
	@echo "🐳 Starting infrastructure with services..."
	@docker compose --profile services up -d

# Start with API gateway (Kong)
infra-gateway:
	@echo "🐳 Starting infrastructure with gateway..."
	@docker compose --profile gateway up -d

# ─────────────────────────────────────────────────────────────────────────────
# Local Kubernetes (k3d + Helm) - Production Install Rehearsal
# ─────────────────────────────────────────────────────────────────────────────
# This is NOT the default day-to-day dev loop. Use it to validate:
# - Helm rendering & upgrades
# - Ingress wiring
# - Runner isolation (taints/nodeSelectors) so Jobs cannot starve the platform

k8-local-init:
	@bash scripts/deploy/k8-local-init.sh

k8-local-up:
	@bash scripts/deploy/k8-local-up.sh

k8-local-down:
	@bash scripts/deploy/k8-local-down.sh

k8-local-destroy:
	@echo "⚠️  This will DELETE the local k3d cluster (all in-cluster state)."
	@read -p "Type 'destroy' to confirm: " CONFIRM && \
	if [ "$$CONFIRM" = "destroy" ]; then \
		bash scripts/deploy/k8-local-down.sh --destroy; \
	else \
		echo "Aborted."; \
	fi

k8-local-deploy:
	@bash scripts/deploy/k8-local-deploy.sh

k8-local-status:
	@bash scripts/deploy/k8-local-status.sh

k8-local-raise: infra-up migrate seed-console-k8-local seed-hosted k8-local-init k8-local-up k8-local-deploy
	@echo "✅ Local K8s environment raised."

# ─────────────────────────────────────────────────────────────────────────────
# Docker Build
# ─────────────────────────────────────────────────────────────────────────────

docker-build-api:
	@echo "🐳 Building API image..."
	@docker build -f Dockerfile.api -t temir-api:local .

docker-build-web:
	@echo "🐳 Building Web image..."
	@docker build -f Dockerfile.web -t temir-web:local .

docker-build-worker:
	@echo "🐳 Building Temporal Worker image..."
	@docker build -f Dockerfile.temporal-worker -t temir-temporal-worker:local .

docker-build-host-agent:
	@echo "🐳 Building Host Agent image..."
	@docker build -f Dockerfile.host-agent -t temir-host-agent:local .

docker-build-slack-proxy:
	@echo "🐳 Building Slack Proxy image..."
	@docker build -f Dockerfile.slack-proxy -t temir-slack-proxy:local .

docker-build-http-proxy:
	@echo "🐳 Building HTTP Proxy image..."
	@docker build -f Dockerfile.http-proxy -t temir-http-proxy:local .

docker-build-mcp-gateway:
	@echo "🐳 Building MCP Gateway image..."
	@docker build -f Dockerfile.mcp-gateway -t temir-mcp-gateway:local .

docker-build-all: docker-build-api docker-build-web docker-build-worker docker-build-host-agent docker-build-slack-proxy docker-build-http-proxy docker-build-mcp-gateway
	@echo "✅ All images built successfully."

# ─────────────────────────────────────────────────────────────────────────────
# Database Migrations
# ─────────────────────────────────────────────────────────────────────────────
#
# Temir uses TWO SEPARATE databases:
#   - temir_control (port 5432): Operational data
#   - temir_ledger  (port 5433): Financial ledger (append-only)
#
# ─────────────────────────────────────────────────────────────────────────────

# Migrate both databases
migrate: migrate-control migrate-ledger
	@echo "✅ All migrations applied successfully"

# Migrate Control database
migrate-control:
	@echo "🔄 Migrating Control database (temir_control)..."
	@docker run --rm --network host \
		-v $(PWD)/db/migrations/control:/flyway/sql \
		flyway/flyway:11 \
		-locations=filesystem:/flyway/sql \
		-url=jdbc:postgresql://localhost:5432/temir_control \
		-user=temir_control_user \
		-password=temir_control_pass \
		-connectRetries=10 \
		migrate

# Migrate Ledger database
migrate-ledger:
	@echo "🔄 Migrating Ledger database (temir_ledger)..."
	@docker run --rm --network host \
		-v $(PWD)/db/migrations/ledger:/flyway/sql \
		flyway/flyway:11 \
		-locations=filesystem:/flyway/sql \
		-url=jdbc:postgresql://localhost:5433/temir_ledger \
		-user=temir_ledger_user \
		-password=temir_ledger_pass \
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
		-url=jdbc:postgresql://localhost:5432/temir_control \
		-user=temir_control_user \
		-password=temir_control_pass \
		-connectRetries=10 \
		info

migrate-info-ledger:
	@echo "📋 Ledger database migration status:"
	@docker run --rm --network host \
		-v $(PWD)/db/migrations/ledger:/flyway/sql \
		flyway/flyway:11 \
		-locations=filesystem:/flyway/sql \
		-url=jdbc:postgresql://localhost:5433/temir_ledger \
		-user=temir_ledger_user \
		-password=temir_ledger_pass \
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
			-url=jdbc:postgresql://localhost:5432/temir_control \
			-user=temir_control_user \
			-password=temir_control_pass \
			-cleanDisabled=false \
			-connectRetries=10 \
			clean && \
		docker run --rm --network host \
			-v $(PWD)/db/migrations/ledger:/flyway/sql \
			flyway/flyway:11 \
			-locations=filesystem:/flyway/sql \
			-url=jdbc:postgresql://localhost:5433/temir_ledger \
			-user=temir_ledger_user \
			-password=temir_ledger_pass \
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
	@docker exec -i temir-postgres-control psql -U temir_control_user -d temir_control < db/seeds/console-demo.sql

seed-console-k8-local:
	@echo "🌱 Seeding console demo data (k8s-local URLs)..."
	@docker exec -i temir-postgres-control psql -U temir_control_user -d temir_control < db/seeds/console-demo.k8s-local.sql

seed-hosted:
	@echo "🌱 Seeding hosted demo data..."
	@docker exec -i temir-postgres-control psql -U temir_control_user -d temir_control < db/seeds/hosted-demo.sql

# ─────────────────────────────────────────────────────────────────────────────
# Code Generation
# ─────────────────────────────────────────────────────────────────────────────

generate:
	@echo "🔧 Generating Go API client..."
	@oapi-codegen -package api -generate types,client,gin -o apps/host-agent/pkg/api/api.gen.go openapi/openapi.yaml

temporal-search-attrs:
	@chmod +x scripts/register-temporal-search-attributes.sh
	@./scripts/register-temporal-search-attributes.sh

export-schemas:
	@pnpm --filter @temir/schemas export:json-schema

# ─────────────────────────────────────────────────────────────────────────────
# Help
# ─────────────────────────────────────────────────────────────────────────────

help:
	@echo ""
	@echo "Temir Development Commands"
	@echo "════════════════════════════════════════════════════════════════"
	@echo ""
	@echo "Setup:"
	@echo "  make bootstrap      First-time setup (install pnpm, dependencies)"
	@echo "  make install        Install dependencies"
	@echo "  make build          Build all packages"
	@echo ""
	@echo "Development:"
	@echo "  make dev            Start all dev servers (API, Web, Worker)"
	@echo "  make dev-api        Start API server only"
	@echo "  make dev-web        Start Web server only"
	@echo "  make dev-worker     Start Temporal Worker only"
	@echo ""
	@echo "Infrastructure:"
	@echo "  make infra-up       Start databases, Temporal, MinIO"
	@echo "  make infra-down     Stop infrastructure"
	@echo "  make infra-logs     Tail infrastructure logs"
	@echo "  make infra-reset    Delete all data and volumes"
	@echo "  make infra-services Start with containerized services"
	@echo ""
	@echo "Local Kubernetes (k3d + Helm):"
	@echo "  make k8-local-init    Generate local values + secret templates"
	@echo "  make k8-local-up      Create/start cluster + install ingress-nginx"
	@echo "  make k8-local-deploy  Build+import images, apply secrets, helm upgrade"
	@echo "  make k8-local-status  Show cluster/namespaces status"
	@echo "  make k8-local-down    Stop the k3d cluster (non-destructive)"
	@echo "  make k8-local-destroy Delete the k3d cluster (destructive)"
	@echo "  make k8-local-raise   One-shot: infra + migrate + seed + k8s deploy"
	@echo ""
	@echo "Database:"
	@echo "  make migrate        Run migrations on both databases"
	@echo "  make migrate-info   Show migration status"
	@echo "  make db-reset       Clean, migrate, and seed"
	@echo "  make seed-console   Seed console demo data"
	@echo "  make seed-console-k8-local Seed console data for local K8s"
	@echo ""
	@echo "Docker:"
	@echo "  make docker-build-all  Build all Docker images"
	@echo "  make docker-build-api  Build API image"
	@echo "  make docker-build-web  Build Web image"
	@echo ""
	@echo "Quality:"
	@echo "  make lint           Run linter"
	@echo "  make typecheck      Run TypeScript type checking"
	@echo "  make test           Run tests"
	@echo "  make ci             Run full CI checks"
	@echo ""
