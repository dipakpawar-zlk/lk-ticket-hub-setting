# LK Ticket Hub

Internal **service-request** system for customer requests that come in by email and SMS: address changes, do-not-contact (DNC) requests and evidence uploads.

- **Phase 1 (manual):** a call-center agent raises a request, and a team leader reviews and resolves it. Every request is tracked and mirrored as a Task on the Lead in Zoho CRM.
- **Phase 2 (agentic):** an AI agent resolves requests, and the team leader reviews what the agent did.

> Status: **Stage 3 (Project setup) — in review.** The app skeleton runs end to end (no product features yet). PRD v2 and the design were approved on 2026-11-19.

## Stack

| Layer | Choice |
|---|---|
| Frontend | React 19 + TypeScript (Vite), Mantine UI, TanStack Query, React Router |
| Backend | FastAPI (Python 3.12, uv), SQLAlchemy 2 + Alembic |
| Database | PostgreSQL 16 |
| System of record | Zoho CRM (Leads, Tasks); `fake-zoho/` stands in locally |
| Sign-in | Zoho OAuth (each user's own Zoho account) |
| Quality | ruff, mypy, pytest · prettier, oxlint, tsc, vitest · pre-commit · GitHub Actions |

## Run it locally

**You need:** Docker Desktop (running), [uv](https://docs.astral.sh/uv/), Node 24+ and `make`.

```bash
cp .env.example .env      # local settings; safe defaults (fake Zoho)
make install              # dependencies + git pre-commit hooks
make up                   # start everything in Docker
```

Then open **http://localhost:5173/system-status**. The System status page should show Backend **OK** and Database **OK**.

| What | Where |
|---|---|
| App | http://localhost:5173 |
| API docs (try endpoints) | http://localhost:8000/api/docs |
| Fake Zoho | http://localhost:8001/health |
| PostgreSQL | `localhost:5432` (lk / lk / lk_ticket_hub) |

Everyday commands (`make help` lists them all):

| Command | Does |
|---|---|
| `make up` / `make down` | Start / stop the stack (database data is kept) |
| `make logs` | Follow all container logs |
| `make test` | All tests (backend, fake Zoho, frontend) |
| `make lint` | Formatting, lint rules and type checks |
| `make fmt` | Auto-format everything |
| `make migrate` | Apply database migrations |

## How we build: SDLC / AI-DLC stages

Each stage ends at a **review gate**. We don't start the next stage until the current one is approved.

| # | Stage | Output | Gate |
|---|---|---|---|
| 0 | Discovery / Pre-PRD | [docs/00-discovery.md](docs/00-discovery.md) | Done |
| 1 | PRD | [docs/01-prd.md](docs/01-prd.md) | Approved (v2) |
| 2 | Design | [architecture](docs/02-architecture.md), [ADRs](docs/adr/), [data model](docs/03-data-model.md), [API](docs/04-api.md), [wireframes](docs/05-ui-wireframes.md) | Approved |
| 3 | Project setup | Backend/frontend skeletons, fake Zoho, linting, tests, Docker Compose, CI | CI green + Zoho checks A1/A2/A7 answered ← we are here |
| 4 | Build in vertical slices | S1 login + roles → S2 raise request → S3 resolve → S4 audit + metrics | Demo + tests per slice |
| 5 | Test / UAT | Unit, integration and E2E tests; UAT in a Zoho sandbox | Sign-off |
| 6 | Security + deploy | Security review, secrets, hosting, monitoring | Go-live checklist |
| 7 | Phase 2 AI-DLC | Eval set → agent → shadow mode → supervised mode | Accuracy target met |

## Repository layout

```
backend/               FastAPI API + worker (app/), Alembic migrations, tests
frontend/              React app (src/features/...), tests next to components
fake-zoho/             Local stand-in for Zoho (dev and CI only, never deployed)
docker-compose.yml     The whole local stack
Makefile               Everyday commands
.github/workflows/     CI
docs/
  00-discovery.md      Pre-PRD: problem, users, constraints, assumptions
  01-prd.md            Product requirements (Stage 1, approved)
  02-architecture.md   How the pieces fit together, plus the key flows (Stage 2)
  03-data-model.md     Database tables and relationships
  04-api.md            Backend API contract
  05-ui-wireframes.md  Screen layouts
  adr/                 Architecture Decision Records: one file per big decision
CLAUDE.md              Rules Claude Code follows in this repo
```
