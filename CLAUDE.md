# CLAUDE.md — LK Ticket Hub

Project rules for Claude Code. Read `README.md` for the stage roadmap and `docs/` for requirements.

## Where we are
- Current stage: **Stage 4: Settings** (owner approved the move on 2026-12-01; ADR-0006 accepted). Work happens on `slice/settings-N-…` branches: 1 foundation, 2 users and roles, 3 SLA, 4 request types, 5 approvals (all built; see the PR for status).
- Scope is the Settings area only. Sign-in is built last: `get_current_user_id` (app/security/current_user.py) is the seam and fails closed until then. No fake login.
- Follow the accepted ADRs in `docs/adr/`. Changing one means writing a new ADR, never silently diverging.
- Move to the next stage only after the user explicitly approves the current gate.

## Commands
- Start / stop the stack: `make up` / `make down` (Docker Desktop must be running). App: http://localhost:5173, API docs: http://localhost:8000/api/docs.
- All checks: `make lint` and `make test`. Auto-format: `make fmt`.
- One backend test: `cd backend && uv run pytest tests/test_health.py::test_health_ok_when_database_reachable`
- One frontend test file: `cd frontend && npx vitest run src/features/system/StatusPage.test.tsx`
- Backend DB tests need PostgreSQL: `make test-backend` starts it and sets `RUN_DB_TESTS=1`.
- New migration: `cd backend && uv run alembic revision --autogenerate -m "..."` (review the generated file before committing).
- Python deps: `uv add <pkg>` (or `uv add --dev`) in `backend/` or `fake-zoho/`; JS deps: `npm install <pkg>` in `frontend/`. Commit lockfiles.

## Code conventions
- Backend: routes in `app/api/v1/<area>.py`, rules in `app/services/`, Zoho calls only through `app/zoho/`. Settings only via `app.config.get_settings()`.
- Every status change goes through the lifecycle service (from slice S2); never update `requests.status` directly.
- Frontend: one folder per feature in `src/features/<area>/` with its `api.ts`, components and `*.test.tsx`. Call the backend only through `src/api/client.ts`.
- mypy runs in strict mode; fix types rather than adding `type: ignore`.

## Teaching mode
- The owner is learning while building. After each step, explain briefly what was done and why, using plain terms first and jargon second.
- Prefer small, reviewable changes. One vertical slice per git branch (`slice/s1-login`, …).

## Source of truth
- Requirements live in `docs/01-prd.md` and decisions in `docs/adr/NNNN-title.md`.
- If code and docs disagree, stop and ask. Don't silently diverge.
- Evidence labels in docs: **[U]** the user stated it · **[R]** seen in the repo · **[A]** an assumption to validate.
  - Never upgrade an [A] to [U] without the user confirming it.

## Workflow per slice (Stage 4 onward)
1. Plan mode: restate the PRD stories and acceptance criteria the slice covers.
2. Write tests alongside the code: pytest for the backend, vitest for the frontend.
3. Run lint, type checks and tests before calling the slice done.
4. Run `/code-review` on the branch before merging.
5. Demo the slice and update the docs if behaviour changed.

## Zoho CRM rules (non-negotiable)
- Development and testing use a **Zoho sandbox org only**. Never call production Zoho from a dev or test run.
- Zoho writes run with the **signed-in user's own OAuth token**. Don't add a shared or service token without an ADR. The one exception is ADR-0007: a configured connection for read-only Lead field metadata, loaded from the private secrets file outside the repo. Never open, print or copy that file.
- Every Zoho write (Task create/update, Lead update, attachment upload) is recorded in our audit log with the user, the request ID and the before/after values.
- Zoho field API names live in configuration, not hard-coded in business logic.

## Security
- Never commit secrets. Use `.env` (git-ignored) and keep `.env.example` up to date.
- Treat customer data (addresses, phone numbers, emails, evidence files) as sensitive: don't log it in plain text, and use no real customer data in fixtures.
- Store OAuth refresh tokens encrypted at rest.
