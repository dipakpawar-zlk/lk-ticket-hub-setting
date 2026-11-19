# ADR-0003: Zoho integration: per-user writes, outbox for reliability, fake Zoho for development

**Status:** Accepted (design approved 2026-11-19) · **Date:** 2026-11-19

## Context

- Every request must create a Task linked to the Lead in Zoho. [U]
- A request must never be lost, even when Zoho is down, slow or rate-limited.
- Writes use the acting user's own token. [U]
- The Zoho sandbox isn't confirmed yet (A7), but development must never touch production Zoho.

## Decision

1. **One Zoho module in the backend (`app/zoho/`)**, organized by what it does:
   - `leads.search`, `leads.get`, `leads.update`
   - `tasks.create`, `tasks.update`
   - `attachments.upload`
   - `fields.list` (Lead field metadata, cached for 10 minutes)

   Every call takes the **acting user**. The client loads that user's token, refreshes it if needed, and retries `429` and `5xx` responses with backoff.
2. **Task ↔ Lead link:** the Task is created with `What_Id = <Lead id>` and `$se_module = "Leads"`.
   - Subject: `[SR-000123] <type name>`
   - Description: a summary and a link back to the app.
   - *To verify against the sandbox in slice S2.*
3. **Outbox pattern** for Task create and update (the things that happen "on the side" of a status change):
   - The status change and an `outbox_jobs` row are committed in **one database transaction**.
   - The API then tries the job right away. If that fails, the **worker** retries it with exponential backoff, up to 24 hours. After that it's marked `dead`, and admins see it on the dashboard.
   - Each job records the `acting_user_id`, whose token it uses.
4. **Apply & Complete is synchronous and action-by-action:**
   - It isn't an outbox job, because the team leader needs immediate feedback.
   - Each action (one Lead update containing all mapped fields, plus one upload per file) is stored in `request_actions` with its status.
   - Retrying runs only the failed or pending actions, so a retry never applies a change twice.
5. **Environments:**
   - `ZOHO_MODE=fake | sandbox | production`.
   - Local development and CI use **fake-zoho**, a small FastAPI app that mimics the endpoints we use and stores data in memory.
   - Staging uses the sandbox. Only production uses production Zoho, and the app refuses to start with `production` unless `APP_ENV=production`.
6. **API limits:** reads are cached briefly (field metadata), and searches are debounced in the UI. Credit usage is visible in the logs.

## Consequences

- **Positive:**
  - "Never lost" is guaranteed by the database, not by hoping Zoho answers.
  - Every slice can be built and tested before the sandbox exists.
  - Retries are safe.
- **Negative:**
  - There's a worker process to run and monitor.
  - Fake Zoho can drift from real Zoho, so it must be checked against the sandbox before UAT. That's an explicit Stage 5 task.

## Alternatives considered

- **Call Zoho directly in the request and fail if Zoho fails:** simplest, but it breaks "never lost". Rejected.
- **Celery + Redis queue:** more power than we need, with two more systems to run. Rejected for now; see 02-architecture §5.
- **Zoho workflow rules or Deluge to create Tasks:** puts logic in two places and is hard to test. Rejected.
