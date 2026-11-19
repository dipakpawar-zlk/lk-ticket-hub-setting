# LK Ticket Hub

Internal **service-request** system for customer requests that come in by email and SMS: address changes, do-not-contact (DNC) requests and evidence uploads.

- **Phase 1 (manual):** a call-center agent raises a request, and a team leader reviews and resolves it. Every request is tracked and mirrored as a Task on the Lead in Zoho CRM.
- **Phase 2 (agentic):** an AI agent resolves requests, and the team leader reviews what the agent did.

> Status: **Stage 3 (Project setup) — next.** PRD v2 and the Stage 2 design were approved on 2026-11-19. No application code yet.

## Stack (planned)

| Layer | Choice | Status |
|---|---|---|
| Frontend | React (Vite + TypeScript) | React confirmed; Vite + TS proposed |
| Backend | FastAPI (Python) | Confirmed |
| Database | PostgreSQL + SQLAlchemy + Alembic | Proposed (ADR in Stage 2) |
| System of record | Zoho CRM (Leads, Tasks) | Confirmed |
| Sign-in | Zoho OAuth (each user's own Zoho account) | Confirmed |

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
