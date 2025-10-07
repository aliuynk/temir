SHELL := /bin/sh

.PHONY: bootstrap install build dev lint format typecheck clean

bootstrap:
	@corepack enable && corepack prepare pnpm@9.7.0 --activate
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


