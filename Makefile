SHELL := /bin/sh

.PHONY: \
	bootstrap \
	install \
	build \
	dev dev-api dev-web dev-worker \
	lint \
	format format-check \
	typecheck \
	test test-web test-api test-e2e \
	ci \
	clean \
	infra-up infra-down infra-logs \
	migrate migrate_info migrate_clean migrate_baseline \
	db-reset \
	seed-console seed-hosted \
	generate \
	temporal-search-attrs \
	export-schemas

bootstrap:
	@corepack enable && corepack prepare pnpm@10.22.0 --activate
	@pnpm install

install:
	@pnpm install

build:
	@pnpm build

dev:
	@pnpm dev

dev-api:
	@pnpm --filter @ac/api dev

dev-web:
	@pnpm --filter @ac/web dev

dev-worker:
	@pnpm --filter @ac/temporal-worker dev

lint:
	@pnpm lint

typecheck:
	@pnpm typecheck

test:
	@pnpm test

test-web:
	@pnpm --filter @ac/web test

test-api:
	@pnpm --filter @ac/api test

ci:
	@pnpm run ci:check

format:
	@pnpm format

format-check:
	@pnpm exec prettier --check .

clean:
	@pnpm clean

infra-up:
	@docker compose up -d

infra-down:
	@docker compose down

infra-logs:
	@docker compose logs -f

migrate:
	@docker run --rm -v $(PWD)/db/migrations:/flyway/sql flyway/flyway:11 \
	-locations=filesystem:/flyway/sql \
	-url=jdbc:postgresql://host.docker.internal:5432/postgres \
	-user=postgres -password=postgres \
	-schemas=public,app_control,app_ledger \
	-connectRetries=10 migrate

migrate_info:
	@docker run --rm -v $(PWD)/db/migrations:/flyway/sql flyway/flyway:11 \
	-locations=filesystem:/flyway/sql \
	-url=jdbc:postgresql://host.docker.internal:5432/postgres \
	-user=postgres -password=postgres \
	-schemas=public,app_control,app_ledger \
	-connectRetries=10 info

migrate_clean:
	@echo "WARNING: This will DROP ALL OBJECTS in database 'postgres'!" && \
	docker run --rm -v $(PWD)/db/migrations:/flyway/sql flyway/flyway:11 \
	-locations=filesystem:/flyway/sql \
	-url=jdbc:postgresql://host.docker.internal:5432/postgres \
	-user=postgres -password=postgres \
	-cleanDisabled=false \
	-schemas=public,app_control,app_ledger \
	-connectRetries=10 clean

migrate_baseline:
	@docker run --rm -v $(PWD)/db/migrations:/flyway/sql flyway/flyway:11 \
	-locations=filesystem:/flyway/sql \
	-url=jdbc:postgresql://host.docker.internal:5432/postgres \
	-user=postgres -password=postgres \
	-schemas=public,app_control,app_ledger \
	-connectRetries=10 -baselineVersion=0 baseline

db-reset:
	@echo "WARNING: db-reset will DROP and RECREATE all objects in 'postgres' locally." && \
	read -p "Type 'reset' to continue: " CONFIRM && \
	if [ "$$CONFIRM" = "reset" ]; then \
		$(MAKE) migrate_clean && \
		$(MAKE) migrate && \
		$(MAKE) seed-console && \
		$(MAKE) seed-hosted ; \
	else \
		echo "Aborted."; \
	fi

seed-console:
	@docker exec -i agentcommons-postgres-1 psql -U postgres -d postgres < db/seeds/console-demo.sql

seed-hosted:
	@docker exec -i agentcommons-postgres-1 psql -U postgres -d postgres < db/seeds/hosted-demo.sql

generate:
	@echo "Generating Go API client..."
	@oapi-codegen -package api -generate types,client,gin -o apps/host-agent/pkg/api/api.gen.go openapi/openapi.yaml

test-e2e:
	@pnpm --filter @ac/api test:e2e

temporal-search-attrs:
	@chmod +x scripts/register-temporal-search-attributes.sh
	@./scripts/register-temporal-search-attributes.sh

export-schemas:
	@pnpm --filter @ac/schemas export:json-schema
