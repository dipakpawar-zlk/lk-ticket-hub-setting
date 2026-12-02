# ADR-0006: Settings: three roles, change approvals, invites and server-side permissions

**Status:** Accepted (approved by the owner 2026-12-01) · **Date:** 2026-12-01

## Context

- The Settings area (users, roles, SLA, request types) was built as a frontend demo with two roles.
- The PRD and data model define three roles: agent, team leader and admin. [U]
- The owner now wants Team Leaders to be able to **propose** configuration changes that the Main Admin approves. This is new: the PRD (§3, E2 to E4) gave Team Leaders no Settings rights. [U]
- The owner wants an Invites feature (admin pre-assigns a role to an email). It was not in the API contract or data model. [U]
- Sign-in will be built last, so the Settings backend must be ready for it without adding fake authentication. [U]

## Decision

1. **Three roles, one fixed permission catalog.** Role keys are `agent`, `team_lead` and `admin`. The catalog lives in `backend/app/security/permissions.py` and is the single source of truth. The frontend reads it from `GET /api/v1/admin/roles` and does not keep its own copy. Permissions belong to roles, never to individual users.

   | Permission | Agent | Team Leader | Admin |
   |---|---|---|---|
   | `requests.create` | yes | yes | no |
   | `requests.view_all`, `requests.reply` | yes | yes | yes |
   | `requests.pick_up` | no | yes | yes |
   | `requests.resolve` (apply to Zoho, reject, ask for info) | no | yes | no |
   | `metrics.view`, `sync_issues.manage` | no | yes | yes |
   | `settings.view` (read request types and SLA) | no | yes | yes |
   | `settings.propose` (submit changes for approval) | no | yes | no |
   | `settings.approve` (review proposals) | no | no | yes |
   | `request_types.manage`, `sla.manage` (apply directly) | no | no | yes |
   | `users.manage` (users, invites, roles) | no | no | yes |
   | `audit.view` | no | no | yes |

   The request rows follow PRD §3: Admin does not raise requests or apply changes to Zoho. This differs from the Settings demo, which showed Admin with every permission. `reply` for Admin is an assumption [A].

2. **Authorization is decided by the server on every request.** `require_permission(...)` loads the user from the database, requires `status = active`, and derives permissions from the current role. Nothing about role or permissions is cached in a cookie, token or browser. A role change or disable takes effect on the user's next request. The frontend's route guards are only for navigation.
3. **The authentication seam.** `app/security/current_user.py` exposes `get_current_user_id`, the only place that knows how a caller is identified. It returns only a user id. `security/rbac.py` then loads the user, role and status from the database on every request. Until sign-in exists, `get_current_user_id` raises 401. There is no dev login, default admin or bypass header. Tests replace it with `dependency_overrides`. When ADR-0002 sign-in is built, only this function changes.
4. **Change approvals.** A Team Leader submits a **proposal** for an SLA or request-type change instead of applying it. A Main Admin approves or rejects it (a reason is required on rejection). Approving re-checks that nothing changed since the proposal, then applies the change through the same service function an Admin uses directly, in one transaction, and records the audit entry. Users, invites and roles are Admin-only and cannot be proposed.
5. **Invites.** An admin can invite an email with a role. The invite lasts 7 days [A] and the app does not send email in Phase 1. When that person first signs in with Zoho using that email, they get the role and become active instead of pending.
6. **Audit.** Every Settings change writes an `audit_log` row in the same transaction: actor, action, target, before and after, a correlation (request) ID and the time.
7. **Safety rules enforced in services:** a user cannot change their own role or status, and the last active admin cannot be demoted or disabled.

## Consequences

- **Positive:** access is enforceable and testable before sign-in exists; adding a role later means a catalog change plus a migration; approvals are auditable.
- **Negative:** until sign-in exists, the Settings API returns 401 to real browsers, so the integrated pages can only be verified with mocked tests. Zoho Lead-field validation also needs a user token, so it runs against fake-zoho until then.
- **Deferred:** ADR-0002 §6 also asks for an `Origin` check on changes. Slice 2 enforces only the `X-Requested-With` header (`security/csrf.py`). There is no cookie to protect until sign-in exists, so the `Origin` check (against an allowed app origin in settings) is added with sign-in.
- Adds two tables (`invites`, `change_proposals`) and an `audit_log.correlation_id` column compared with the Stage 2 data model.

## Alternatives considered

- **A temporary dev login:** quick, but it could survive into production. Rejected.
- **Permissions per user:** flexible, but harder to review and to keep correct. Rejected for Phase 1.
- **Permissions stored in the session token:** a stale token would keep admin access after a demotion. Rejected.
