SHELL := /bin/sh

.PHONY: bootstrap install build dev lint format typecheck clean migrate migrate_info migrate_clean migrate_baseline seed-console seed-hosted generate

bootstrap:
	@corepack enable && corepack prepare pnpm@10.22.0 --activate
	@pnpm install

install:
	@pnpm install

build:
	@pnpm build

dev:
	@pnpm dev

lint:
	@pnpm lint

typecheck:
	@pnpm typecheck

format:
	@pnpm format

clean:
	@pnpm clean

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

seed-console:
	@docker exec -i agentcommons-postgres-1 psql -U postgres -d postgres < db/seeds/console-demo.sql

seed-hosted:
	@docker exec -i agentcommons-postgres-1 psql -U postgres -d postgres < db/seeds/hosted-demo.sql

generate:
	@echo "Generating Go API client..."
	@oapi-codegen -package api -generate types,client,gin -o apps/host-agent/pkg/api/api.gen.go openapi/openapi.yaml
