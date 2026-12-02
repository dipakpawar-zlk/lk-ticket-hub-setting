# 03 — Data Model

**Stage:** 2 · **Status:** APPROVED 2026-11-19 · **Database:** PostgreSQL 16 ([ADR-0001](adr/0001-tech-stack.md))

**How to read this**
- Each table is a spreadsheet-like list of records, and each row of a table below describes one column.
- Lines in the diagram show which records point at which. For example, a request belongs to one user, the agent who raised it.

## 1. Relationships

```mermaid
erDiagram
  users ||--o{ sessions : has
  users ||--o| zoho_tokens : has
  users ||--o{ requests : "raises (raised_by)"
  users ||--o{ requests : "works on (assignee)"
  request_types ||--o{ request_type_versions : "has versions"
  request_type_versions ||--o{ requests : "defines"
  requests ||--o{ request_comments : has
  requests ||--o{ attachments : has
  requests ||--o{ request_actions : "apply steps"
  requests ||--o{ outbox_jobs : "Zoho sync jobs"
  requests ||--o{ audit_log : "history"
  profile_role_map }o--|| users : "suggests role for"
```

## 2. Tables

### Identity and access

**`users`**

| Column | Type | Notes |
|---|---|---|
| id | uuid PK | |
| zoho_user_id | text unique | from Zoho at login |
| email, full_name | text | |
| zoho_profile_name | text | updated at each login |
| suggested_role | enum(agent, team_lead, admin) null | from `profile_role_map` |
| role | enum null | **set by the admin**; null until approved |
| status | enum(pending, active, deactivated) | |
| approved_by, approved_at | uuid, timestamptz | |
| created_at, last_login_at | timestamptz | |

**`invites`** (ADR-0006): id uuid PK, email (lower-case), role enum(agent, team_lead, admin), status enum(pending, used, expired, revoked), invited_by, created_at, expires_at (created + 7 days [A]), used_at null. At most one `pending` invite per email.

**`change_proposals`** (ADR-0006): id uuid PK, entity_type enum(settings, request_type), entity_id uuid null (the request type; null for settings and for "create"), action text (`update`, `create`, `save_draft`, `publish`, `activate`, `deactivate`), payload jsonb (the proposed values, in the same shape as the matching save), base_version text null (a fingerprint of what was changing when proposed; approving is refused if it no longer matches), summary text, status enum(pending, approved, rejected, withdrawn), proposed_by, proposed_at, reviewed_by null, reviewed_at null, review_note text null (the reason, required on rejection).

**`profile_role_map`**: zoho_profile_name (PK) → suggested_role. Maintained by the admin (E1).

**`sessions`**: id_hash (PK), user_id, created_at, last_seen_at, expires_at. ([ADR-0002](adr/0002-auth-zoho-oauth.md))

**`zoho_tokens`**: user_id (PK), refresh_token_enc, access_token_enc, access_expires_at, api_domain, scopes, updated_at. The `_enc` columns are AES-GCM encrypted.

### Request types ([ADR-0004](adr/0004-configurable-request-types.md))

**`request_types`**

| Column | Type | Notes |
|---|---|---|
| id | uuid PK | |
| key | text unique | e.g. `address_change` |
| name, description | text | |
| is_builtin | bool | built-ins can't be deleted |
| is_active | bool | E3: deactivated types are hidden for new requests |
| current_version_id | uuid null | the published version agents use. It has no database foreign key (the two tables would point at each other). The service only sets it to a version of the same type |
| draft_definition | jsonb null | work in progress in the admin builder |

**`request_type_versions`**: id, request_type_id, version (int), definition (jsonb, **immutable**), published_by, published_at. Unique on (request_type_id, version).

### Requests

**`requests`**

| Column | Type | Notes |
|---|---|---|
| id | uuid PK | |
| number | bigint unique (sequence) | shown as `SR-000123` |
| request_type_id | uuid → request_types | which type (stays the same across versions; used for filters and the duplicate warning) |
| type_version_id | uuid → request_type_versions | the exact definition it was raised with |
| lead_zoho_id | text | the Lead |
| lead_snapshot | jsonb | name, phone, email and Lead Status at raise time, so the list shows without calling Zoho |
| source_channel | enum(email, sms) | |
| received_at | timestamptz | when the customer contacted us |
| customer_message | text | pasted original |
| agent_notes | text null | |
| priority | enum(normal, urgent) | |
| answers | jsonb | `{ "street": "...", "proof": ["<attachment id>", ...] }` |
| status | enum(new, in_review, needs_info, completed, rejected) | changed only via `services/lifecycle.py` |
| raised_by | uuid → users | |
| assignee_id | uuid null → users | set at pickup |
| due_at | timestamptz | created_at + 1 business day (SLA). [A] The clock starts when the agent raises the request, not when the customer contacted us |
| zoho_task_id | text null | filled once the Task is created |
| zoho_sync_state | enum(pending, synced, failed) | shown as a badge |
| rejection_reason | text null | |
| created_at, updated_at, completed_at | timestamptz | |

Indexes: (status, priority, created_at) for the queue; (lead_zoho_id, request_type_id, status) for the duplicate warning; (raised_by).

**`request_comments`**: id, request_id, author_id, body, kind (comment, needs_info, response, rejection), created_at.

**`attachments`**: id, request_id, comment_id null, storage_key (random), original_name, mime_type, size_bytes, sha256, uploaded_by, uploaded_at, zoho_attachment_id null. ([ADR-0005](adr/0005-evidence-file-storage.md))

**`request_actions`**: the steps of Apply & Complete ([ADR-0003](adr/0003-zoho-integration.md) §4).

| Column | Type | Notes |
|---|---|---|
| id | uuid PK | |
| request_id | uuid | |
| seq | int | execution order |
| kind | enum(lead_update, attach_file) | `lead_update` holds all field updates in one call |
| payload | jsonb | e.g. `{ "Street": "...", "Lead_Status": "..." }` or `{ "attachment_id": "..." }` |
| before_values | jsonb null | Lead values read just before the write |
| status | enum(pending, succeeded, failed) | |
| error | text null | plain-language message |
| executed_by, executed_at | uuid, timestamptz | |

### Reliability and audit

**`outbox_jobs`**: id, request_id, kind (task_create, task_update), payload jsonb, acting_user_id, status (pending, done, failed, dead), attempts, next_attempt_at, last_error, created_at.

**`audit_log`** (append-only: the app's database user has INSERT and SELECT only)

| Column | Type | Notes |
|---|---|---|
| id | bigint PK | |
| at | timestamptz | |
| actor_user_id | uuid null | null = system or worker |
| request_id | uuid null | |
| entity_type, entity_id | text | e.g. `request`, `request_type`, `user`, `settings` |
| action | text | e.g. `request.created`, `status.changed`, `zoho.lead_updated`, `type.published`, `user.role_set` |
| before, after | jsonb null | changed values |
| correlation_id | text null | the HTTP request ID, to tie related rows together (ADR-0006) |

### Settings and caches

**`settings`**: key (PK), value jsonb, updated_by, updated_at. One row per key (the Settings slice 3 shapes, validated in `app/schemas/sla.py`):
- `sla`: `{ "value": 1, "unit": "business_days" | "business_hours" }`. Defaults to 1 business day. Limits: 1 to 60 business days, or 1 to 720 business hours.
- `business_hours`: `{ "days": ["mon", ...], "start": "09:00", "end": "18:00" }`. At least one day, and start before end.
- `timezone`: an IANA name such as `America/New_York` [A].
- `holidays`: a list of ISO dates, at most 100, no duplicates.
Until an admin saves, the defaults in `app/services/sla_settings.py` are used.

**`zoho_field_cache`**: module (PK), payload jsonb, fetched_at. Cached Lead field metadata for the admin builder.

## 3. Rules the database enforces

- **Status changes:** only the lifecycle service changes `requests.status`. Code review checks this, and a unit test exists for each allowed and each forbidden transition.
- **Pick-up race:** pickup runs `UPDATE requests SET assignee_id = :me ... WHERE id = :id AND assignee_id IS NULL`. If no row changes, someone else already has it.
- **Immutability:** `request_type_versions.definition` is never updated, and `audit_log` has no UPDATE or DELETE grant.
- **PII:** lives in `requests`, `request_comments`, `attachments` and `audit_log`. Access only goes through role-checked API endpoints. Retention is still open (ADR-0005).
