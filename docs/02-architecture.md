# 02 — Architecture

**Stage:** 2 · **Status:** APPROVED 2026-11-19 · **Inputs:** [01-prd.md](01-prd.md) (v2, approved)

This document explains **how the system is put together**. The big decisions, and why they were made, are recorded separately as ADRs in [adr/](adr/).

---

## 1. The big picture

```
                 Browser (agents, team leaders, admins)
                              │  HTTPS, session cookie
                              ▼
┌──────────────────────── Frontend (React + Vite + TS) ────────────────────────┐
│  Pages: Requests · Queue · Request detail · Admin (users, types, settings)   │
│  Dynamic form renderer (builds the form from the request-type definition)    │
└──────────────────────────────┬───────────────────────────────────────────────┘
                               │  JSON REST  /api/v1/...
                               ▼
┌──────────────────────── Backend API (FastAPI, Python) ───────────────────────┐
│  api/        HTTP routes + role checks (RBAC)                                 │
│  services/   business rules: lifecycle, SLA, request types, audit             │
│  zoho/       Zoho client: OAuth, Leads, Tasks, Attachments, Field metadata    │
│  storage/    evidence file storage (local disk in dev → object storage later) │
└───────┬───────────────────────────┬───────────────────────────┬──────────────┘
        │ SQL                       │ files                     │ HTTPS (user's own token)
        ▼                           ▼                           ▼
┌──────────────┐          ┌──────────────────┐         ┌──────────────────────┐
│ PostgreSQL   │          │ File storage     │         │ Zoho CRM             │
│ requests,    │          │ evidence files   │         │ Leads · Tasks ·      │
│ audit log,   │          └──────────────────┘         │ Attachments · Fields │
│ outbox, ...  │                                       └──────────────────────┘
└──────▲───────┘                                                  ▲
       │ polls outbox                                             │
┌──────┴───────────────── Worker (same Python codebase) ──────────┴────────────┐
│  Retries Zoho Task create/update jobs that failed or are still pending        │
└───────────────────────────────────────────────────────────────────────────────┘
```

**In plain terms**
- The **frontend** is what people see and click.
- The **backend** is the only part that talks to the database and to Zoho, and it decides who is allowed to do what.
- The **database** is the master copy of every request. Zoho gets a mirror of each request as a Task on the Lead.
- The **worker** is a small background process. If Zoho was down or slow when something happened, the worker keeps retrying until Zoho is updated. This is how the requirement "a request is never lost" holds even when Zoho fails.

## 2. Key flows

### 2.1 Sign-in (PRD Epic A, [ADR-0002](adr/0002-auth-zoho-oauth.md))

```mermaid
sequenceDiagram
  participant B as Browser
  participant API as Backend
  participant Z as Zoho Accounts
  participant DB as PostgreSQL
  B->>API: GET /api/v1/auth/login
  API-->>B: redirect to Zoho (state, PKCE)
  B->>Z: user signs in, approves scopes
  Z-->>B: redirect /auth/callback?code=...
  B->>API: GET /auth/callback?code
  API->>Z: exchange code → access + refresh token
  API->>Z: who is this? (user id, email, profile)
  API->>DB: upsert user; store refresh token (encrypted)
  alt user has no approved role
    API->>DB: suggest role from profile→role map, status = pending
    API-->>B: session cookie → "Waiting for admin approval"
  else approved
    API-->>B: session cookie → home page
  end
```

### 2.2 Agent raises a request (Epic B)

```mermaid
sequenceDiagram
  participant A as Agent (browser)
  participant API as Backend
  participant DB as PostgreSQL
  participant Z as Zoho CRM
  A->>API: search Leads "jane 555"
  API->>Z: Leads search (agent's token)
  Z-->>API: matches
  A->>API: upload evidence files (if any)
  API->>DB: store file metadata (file → storage)
  A->>API: POST /requests {type, lead, answers}
  API->>DB: ONE transaction: insert request (status New, due_at = +1 business day)<br/>+ audit entry + outbox job "create Zoho Task"
  API-->>A: 201 SR-000123
  API->>Z: try outbox job now: create Task linked to Lead (agent's token)
  alt success
    API->>DB: save zoho_task_id, job done
  else Zoho error
    API->>DB: job failed → worker retries with backoff; request shows "Zoho sync pending"
  end
```

The request is committed to our database **before** we call Zoho. Zoho trouble can delay the Task, but it can never lose the request.

### 2.3 Team leader applies and completes (Epic C)

```mermaid
sequenceDiagram
  participant T as Team leader
  participant API as Backend
  participant DB as PostgreSQL
  participant Z as Zoho CRM
  T->>API: POST /requests/{id}/pickup
  API->>DB: assign if unassigned (atomic) → In Review; outbox: Task → In Progress
  T->>API: GET /requests/{id}/zoho-preview
  API->>Z: read current Lead values for mapped fields (TL's token)
  API-->>T: before / after table
  T->>API: POST /requests/{id}/apply
  API->>DB: create action rows (lead_update, attach file 1..n) if not already present
  loop each pending/failed action
    API->>Z: perform action (TL's token)
    API->>DB: mark succeeded/failed + audit (before/after)
  end
  alt all succeeded
    API->>DB: status Completed; outbox: Task → Completed
  else some failed
    API-->>T: which actions failed and why; status stays In Review (retry re-runs only failed)
  end
```

### 2.4 Request lifecycle (state machine)

The allowed transitions are coded in one place (`services/lifecycle.py`). Any other move is rejected.

| From | To | Who | Side effects |
|---|---|---|---|
| New | In Review | TL (pickup) | assign to TL; Task → In Progress |
| In Review | Needs Info | TL | comment required; Task → Waiting for input |
| Needs Info | In Review | Agent (respond) | comment or files required |
| In Review | Completed | System, after all apply actions succeed | Task → Completed |
| New / In Review / Needs Info | Rejected | TL | reason required; Task → Completed, with the reason |

## 3. Code layout (created in Stage 3)

```
lk-ticket-hub/
├── backend/
│   ├── app/
│   │   ├── main.py              FastAPI app, router registration
│   │   ├── config.py            settings from environment (.env)
│   │   ├── db.py                SQLAlchemy engine/session
│   │   ├── api/v1/              auth, leads, requests, request_types, admin, metrics
│   │   ├── models/              SQLAlchemy tables (see 03-data-model.md)
│   │   ├── schemas/             Pydantic request/response shapes (see 04-api.md)
│   │   ├── services/            lifecycle, requests, request_types, sla, audit
│   │   ├── security/            sessions, rbac, crypto (token encryption)
│   │   ├── zoho/                client, oauth, leads, tasks, attachments, fields
│   │   ├── storage/             base interface, local disk implementation
│   │   └── worker.py            outbox retry loop
│   ├── migrations/              Alembic
│   └── tests/                   unit/, integration/ (Zoho mocked with respx)
├── frontend/
│   └── src/
│       ├── api/                 typed client generated from the backend's OpenAPI
│       ├── features/            requests/, queue/, admin/, auth/
│       ├── components/          shared UI, DynamicForm
│       └── routes.tsx
├── fake-zoho/                   tiny stand-in Zoho API for local dev and E2E tests
├── docker-compose.yml           postgres + backend + worker + frontend + fake-zoho
└── docs/
```

**Why there's a `fake-zoho/`**
- You're still checking whether a Zoho sandbox is available (A7). A small fake Zoho lets us build and test every slice without touching real Zoho.
- Before go-live, the same code is pointed at the real sandbox for UAT. Only configuration changes; see [ADR-0003](adr/0003-zoho-integration.md).

## 4. Cross-cutting concerns

| Concern | Approach |
|---|---|
| **Authorization** | Every endpoint declares the roles allowed to call it, through a FastAPI dependency (`require_role("team_lead")`). The frontend hides buttons, but the backend is what enforces access. |
| **Audit** | `services/audit.py` writes one row per change, inside the same DB transaction as the change. The database user the app runs as has no UPDATE or DELETE permission on `audit_log`. |
| **SLA** | `due_at` is calculated when the request is raised: 1 business day, using the admin's business hours, timezone and holidays. The queue highlights a request when `now > due_at` and it isn't closed. |
| **Errors** | The API returns a consistent JSON error shape (see 04-api). Zoho errors are turned into plain-language messages. |
| **Logging** | Structured JSON logs with request IDs. Customer PII (addresses, phone numbers, message text) is never logged. |
| **Config** | Everything environment-specific lives in `.env`: the Zoho data center, client ID and secret, DB URL and encryption key. Zoho field API names live in request-type definitions, not in code. |
| **Testing** | Backend: pytest, with respx for Zoho mocks. Frontend: vitest and React Testing Library. E2E: Playwright against docker-compose with fake-zoho. |

## 5. What's deliberately *not* here (keeping it simple)

- **No Redis, Celery or message queue.** At our volume, the PostgreSQL outbox table plus one worker process is enough, and it's far easier to understand. We can revisit this if volume grows.
- **No microservices.** It's one backend codebase, run as two processes (the API and the worker).
- **No hosting decision yet.** Everything runs in Docker containers, so it can move to any host. The hosting decision is made in Stage 6.

## 6. Open design items

| # | Item | Needed by |
|---|---|---|
| A1/A2/A7 | Zoho permissions and sandbox (you're researching) | Stage 3 gate |
| D1 | Exact OAuth scopes and the "current user + profile" endpoint, confirmed against Zoho docs and the sandbox | Slice S1 |
| D2 | Which Task "Status" picklist values exist in your org (for Waiting for input, etc.) | Slice S2 |
| D3 | Hosting target | Stage 6 |
| T1 | Default business hours and timezone | Slice S4 |
