# ADR-0001: Tech stack

**Status:** Accepted (design approved 2026-11-19) · **Date:** 2026-11-19

## Context

- The owner set FastAPI for the backend and React for the frontend. [U]
- We still need to choose a database, the frontend tooling and the local development setup.
- The owner is learning, so we favour tools that are popular, well documented and few in number.

## Decision

| Layer | Choice | Why |
|---|---|---|
| Backend language and framework | **Python 3.12 + FastAPI** | Owner's choice. Generates OpenAPI docs automatically, and uses typed request/response models (Pydantic). |
| Python packaging | **uv** | One fast tool for virtual environments and dependencies. |
| Database | **PostgreSQL 16** | Reliable and free. JSONB columns suit our configurable request types (ADR-0004). Supports row locking for "pick up". |
| ORM and migrations | **SQLAlchemy 2.x + Alembic** | The standard choice in the FastAPI world. Migrations are code reviewed in pull requests. |
| Frontend | **React 18 + TypeScript + Vite** | Owner chose React. TypeScript catches mistakes early, and Vite is the simplest modern build tool. |
| UI components | **Mantine** | Ready-made tables, forms, modals and date pickers, so we write less custom CSS. Beginner-friendly docs. |
| Data fetching | **TanStack Query** | Handles loading, caching and refetching of API data. |
| Forms | **react-hook-form + zod** | Validation, including forms generated dynamically from request types. |
| API client | **openapi-typescript**, generated from FastAPI's OpenAPI spec | Frontend and backend types can't drift apart. |
| Local environment | **Docker Compose** | One command starts postgres, the API, the worker, the frontend and fake-zoho. |
| Quality | ruff + mypy + pytest (backend); eslint + prettier + vitest (frontend); Playwright (E2E); pre-commit; GitHub Actions CI | Catches problems automatically before review. |

## Consequences

- **Positive:** a small, mainstream stack with lots of tutorials and help. Every part runs locally.
- **Negative:** two languages, Python and TypeScript. Mantine ties the UI to one component library, though swapping it later would be a contained change.

## Alternatives considered

- **SQLite instead of PostgreSQL:** simpler to start with, but weak on concurrent writes and row locking, and it isn't what we'd run in production. Rejected.
- **Next.js:** adds server rendering we don't need for an internal tool. Rejected.
- **shadcn/ui + Tailwind:** very flexible, but more assembly is required. Mantine is faster for a learner.

## Implementation notes (Stage 3)

These record tool versions picked up at setup. They don't change the decision above.

- The current Vite template installs **React 19** (the table says React 18). We kept 19, the supported major version, and Mantine supports it.
- The template uses **oxlint** for linting instead of eslint. oxlint is faster and needs almost no configuration, so we kept it. prettier still handles formatting.
- Local and CI Node version: **26**.
