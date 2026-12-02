# 04 — API Contract

**Stage:** 2 · **Status:** APPROVED 2026-11-19

**How to read this**
- This is the list of "doors" the frontend can knock on.
- Each row gives the HTTP method, the path, who is allowed to use it, and what it does.
- FastAPI generates the full machine-readable spec (OpenAPI, viewable at `/docs`) from the code. This document is the agreed plan that the code must match.

## Conventions

- Base path: `/api/v1`. The format is JSON, except for file uploads (multipart).
- **Auth:** session cookie ([ADR-0002](adr/0002-auth-zoho-oauth.md)). Requests that change data must send the `X-Requested-With: lk-ticket-hub` header.
- **Settings access:** the server checks a permission on every `/admin/*` call, derived from the user's current role in the database (ADR-0006). Until sign-in exists these calls return 401.
- **Roles:** `A` = agent, `T` = team leader, `D` = admin, `*` = any active user. Pending users can only call `/me` and `/auth/*`.
- **Lists** are paginated with `?page=1&page_size=25` and return `{ items, total, page, page_size }`.
- **Errors** always use one shape:

```json
{ "error": { "code": "zoho_permission_denied", "message": "Zoho says you don't have permission to edit this Lead.", "details": {} } }
```

| HTTP | When |
|---|---|
| 400 | validation failed (`details` lists the field errors) |
| 401 | not signed in or session expired |
| 403 | role not allowed, or user pending |
| 404 | not found |
| 409 | conflict, e.g. already picked up by someone else, or an invalid status transition |
| 502 | Zoho error that we translated into a plain message |

## Auth (Epic A)

| Method | Path | Who | Purpose |
|---|---|---|---|
| GET | `/auth/login` | public | Redirect to Zoho sign-in |
| GET | `/auth/callback` | public | Zoho returns here. Creates the session, then redirects to the app |
| POST | `/auth/logout` | * | End the session |
| GET | `/me` | signed-in (incl. pending) | `{ id, name, email, role, role_label, status, permissions }`. `permissions` lists what the user's current role may do (empty unless the user is active). The frontend uses it only to decide what to show |

## Leads (Zoho passthrough, B1 and C3)

| Method | Path | Who | Purpose |
|---|---|---|---|
| GET | `/leads/search?q=` | A T | Search Zoho Leads by name, phone or email, using the caller's token. Returns `[{ zoho_id, name, phone, email, address, lead_status }]` |
| GET | `/leads/{zoho_id}` | A T | Lead summary |

## Request types: read (B2)

| Method | Path | Who | Purpose |
|---|---|---|---|
| GET | `/request-types` | * | Active types with their **current published definition** (used to render the form) |

## Uploads (B2, B4)

| Method | Path | Who | Purpose |
|---|---|---|---|
| POST | `/uploads` (multipart) | A T | Store a file and return `{ attachment_id, name, size }`. The file stays unlinked until a request or comment references it, and unlinked files are purged after 24 hours |
| GET | `/attachments/{id}` | * | Download, after a permission check |

## Requests (Epics B, C)

| Method | Path | Who | Purpose |
|---|---|---|---|
| POST | `/requests` | A T | Raise a request. Body: `{ request_type_id, lead_zoho_id, source_channel, received_at, customer_message, agent_notes?, priority, answers }`. The answers are validated against the type's current version, and the call returns the request with its `number` |
| GET | `/requests` | * | List. Filters: `scope=mine\|all`, `status`, `type`, `assignee`, `raised_by`, `overdue=true`, `needs_my_input=true`, `q` (number or lead name) |
| GET | `/requests/duplicates?lead_zoho_id=&request_type_id=` | A T | Open requests of the same type for the same Lead (duplicate warning) |
| GET | `/requests/{id}` | * | Full detail, including comments, attachments, actions, the history (from the audit log) and the Zoho sync state |
| POST | `/requests/{id}/comments` | * | Add a comment (optionally with `attachment_ids`) |
| POST | `/requests/{id}/pickup` | T | Assign to me and set In Review. Returns 409 if someone else already has it |
| POST | `/requests/{id}/needs-info` | T (assignee) | `{ comment }` → Needs Info |
| POST | `/requests/{id}/respond` | A (raiser) | `{ comment, attachment_ids? }` → In Review |
| GET | `/requests/{id}/zoho-preview` | T (assignee) | Current Lead values compared with the proposed values for each mapped field |
| POST | `/requests/{id}/apply` | T (assignee) | Run the pending or failed actions. Returns `{ status, actions: [{ seq, kind, status, error }] }` |
| POST | `/requests/{id}/reject` | T | `{ reason }` → Rejected |
| POST | `/requests/{id}/retry-sync` | T D | Retry a failed Zoho Task sync job right away |

## Metrics (D2)

| Method | Path | Who | Purpose |
|---|---|---|---|
| GET | `/metrics/summary?from=&to=` | T D | Counts by status and type, median time to complete, number of SLA breaches |

## Admin (Epic E)

| Method | Path | Who | Purpose |
|---|---|---|---|
| GET | `/admin/users?q=&status=&role=` | D | Users, pending first, with their suggested role. `q` matches email, name, role or status |
| PATCH | `/admin/users/{id}` | D | `{ role?, status? }`. Approve = `{ role, status: "active" }` on a pending user. Also changes a role, or sets `deactivated` / `active`. Refused for your own account (403 `cannot_change_self`) and for the last active admin (409 `last_admin`) |
| GET / PUT | `/admin/profile-role-map` | D | The Zoho profile → suggested role table |
| GET | `/admin/zoho/lead-fields?refresh=` | T D | Lead field metadata (API name, label, type, read-only, picklist values), cached |
| GET | `/admin/request-types` | T D | All types, including inactive ones and drafts |
| POST | `/admin/request-types` | D | Create a type: `{ key, name, description }` plus an empty draft |
| PUT | `/admin/request-types/{id}/draft` | D | Save the draft definition. It's validated for shape only |
| GET | `/admin/request-types/{id}` | T D | One type: the draft, the published definition, and the version history |
| POST | `/admin/request-types/{id}/validate` | T D | Check the saved draft against live Zoho Lead fields, using the caller's own Zoho token. Returns `{ ok, problems }`. Changes nothing |
| POST | `/admin/request-types/{id}/publish` | D | Fully validate the draft against Zoho metadata ([ADR-0004](adr/0004-configurable-request-types.md) §3) and create a new version. Returns 400 with the specific problems if invalid |
| POST | `/admin/request-types/{id}/activate` · `/deactivate` | D | E3 |
| GET / PUT | `/admin/settings` | GET: T D · PUT: D | SLA, business hours, timezone, holidays (E4) |
| GET | `/admin/roles` | T D | The roles, the permission catalog and user counts per role (ADR-0006) |
| GET / POST | `/admin/invites` | D | List or create invites `{ email, role }` (ADR-0006) |
| POST | `/admin/invites/{id}/revoke` | D | Revoke a pending invite |
| POST | `/admin/proposals` | T | Propose an SLA or request-type change `{ entity_type, action, entity_id?, payload }` (ADR-0006). Actions: `update` (settings), `create`, `save_draft`, `publish`, `activate`, `deactivate` (request types). A publish proposal is checked against Zoho with the proposer's token |
| GET | `/admin/proposals?status=` | T D | List proposals (a team leader sees their own) |
| GET | `/admin/proposals/{id}` | T D | One proposal with what is proposed, what is live, and `stale` |
| POST | `/admin/proposals/{id}/withdraw` | T | The proposer withdraws a pending proposal |
| POST | `/admin/proposals/{id}/approve` · `/reject` | D | Apply the change in one transaction (409 `proposal_stale` if it changed since), or reject it with `{ reason }` |
| GET | `/admin/outbox?status=failed,dead` | D | Zoho sync jobs that need attention |
| GET | `/admin/audit?entity_type=&request_id=&from=&to=` | D | Search the audit log |

## PRD traceability

| PRD story | Endpoints |
|---|---|
| A1 | `/auth/*`, `/me` |
| B1 | `/leads/search`, `/leads/{id}` |
| B2 | `/request-types`, `/uploads`, `POST /requests`, `/requests/duplicates` |
| B3 | `GET /requests`, `GET /requests/{id}` |
| B4 | `/requests/{id}/respond`, `needs_my_input` filter |
| C1 | `GET /requests` (queue filters, `overdue`) |
| C2 | `/requests/{id}/pickup` |
| C3 | `/requests/{id}/zoho-preview`, `/requests/{id}/apply` |
| C4 | `/requests/{id}/reject`, `/requests/{id}/needs-info` |
| D1 | (written internally) + `/admin/audit` |
| D2 | `/metrics/summary` |
| E1 | `/admin/users`, `/admin/profile-role-map` |
| E2 | `/admin/zoho/lead-fields`, `/admin/request-types*` (create, draft, publish) |
| E3 | `/admin/request-types/{id}/activate`, `/deactivate` |
| E4 | `/admin/settings` |
