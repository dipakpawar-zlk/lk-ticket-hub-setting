# Everyday commands. Run `make help` to list them.

.DEFAULT_GOAL := help
.PHONY: help install up down logs ps migrate test test-backend test-fake-zoho test-frontend lint fmt

help: ## List commands
	@grep -E '^[a-zA-Z_-]+:.*?## ' $(MAKEFILE_LIST) | awk 'BEGIN {FS = ":.*?## "}; {printf "  make %-16s %s\n", $$1, $$2}'

install: ## Install all dependencies on your Mac and the git pre-commit hooks
	cd backend && uv sync
	cd fake-zoho && uv sync
	cd frontend && npm ci
	cd backend && uv run pre-commit install

up: ## Start everything in Docker (app at http://localhost:5173)
	docker compose up --build -d --wait
	@echo ""
	@echo "  App        http://localhost:5173"
	@echo "  API docs   http://localhost:8000/api/docs"
	@echo "  Fake Zoho  http://localhost:8001/health"

down: ## Stop everything (data in the database is kept)
	docker compose down

logs: ## Follow logs from all containers
	docker compose logs -f

ps: ## Show container status
	docker compose ps

migrate: ## Apply database migrations
	docker compose exec backend alembic upgrade head

test: test-backend test-fake-zoho test-frontend ## Run all tests

test-backend: ## Backend tests (starts PostgreSQL if needed)
	docker compose up -d --wait postgres
	cd backend && RUN_DB_TESTS=1 DATABASE_URL=postgresql+psycopg://lk:lk@localhost:$${POSTGRES_PORT:-5432}/lk_ticket_hub uv run pytest

test-fake-zoho: ## Fake Zoho tests
	cd fake-zoho && uv run pytest

test-frontend: ## Frontend tests
	cd frontend && npm test

lint: ## Check formatting, lint rules and types everywhere
	cd backend && uv run ruff format --check . && uv run ruff check . && uv run mypy app tests
	cd fake-zoho && uv run ruff format --check . && uv run ruff check . && uv run mypy .
	cd frontend && npm run format:check && npm run lint && npm run typecheck

fmt: ## Auto-format all code
	cd backend && uv run ruff format . && uv run ruff check --fix .
	cd fake-zoho && uv run ruff format . && uv run ruff check --fix .
	cd frontend && npm run format
