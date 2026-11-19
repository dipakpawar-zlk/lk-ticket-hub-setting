# ADR-0002: Sign-in with Zoho OAuth, server-side sessions, admin-confirmed roles

**Status:** Accepted (design approved 2026-11-19) · **Date:** 2026-11-19

## Context

- Everyone signs in with their Zoho account. [U]
- Zoho writes must run with each person's **own** Zoho permissions. [U]
- So the backend needs each user's Zoho token, and it has to be able to refresh it.
- Roles are suggested from the Zoho profile and confirmed by an admin. [U]

## Decision

1. **OAuth 2.0 authorization-code flow, done by the backend** (with `state` and PKCE).
   - The browser never sees Zoho tokens.
   - Zoho's data center (accounts and API domain, for example `.com` or `.eu`) is configuration, not code.
2. **Token storage:**
   - The refresh token is stored **encrypted** in `zoho_tokens` (AES-GCM, with the key from the environment `TOKEN_ENCRYPTION_KEY`).
   - Short-lived access tokens are cached encrypted alongside it and refreshed automatically when they expire.
3. **Sessions:**
   - After login, the backend creates a random session ID and stores only its hash in `sessions`.
   - The browser receives it as an `httpOnly; Secure; SameSite=Lax` cookie.
   - Inactivity timeout of **30 minutes** and an absolute lifetime of **12 hours**. [A, configurable]
   - Logout deletes the session row.
4. **Roles:**
   - On first login the user row is created with `status = pending`, and `suggested_role` is taken from the admin-maintained `profile_role_map` (Zoho profile → role).
   - Pending users can only see a "Waiting for approval" page.
   - An admin sets `role` and `status = active`. The admin's choice is final.
5. **Bootstrap admin:** the first admin is set by an environment variable (`BOOTSTRAP_ADMIN_EMAILS`), so the very first install isn't locked out.
6. **CSRF:** state-changing requests need a custom header (`X-Requested-With`) and check the `Origin`. Combined with SameSite cookies, this blocks cross-site form attacks.

## Consequences

- **Positive:**
  - No passwords for us to manage.
  - Zoho enforces each person's permissions on writes, and Zoho's own audit trail shows the real person.
  - Revoking someone is instant: an admin deactivates the user, or their Zoho access is removed.
- **Negative:**
  - We hold refresh tokens for every user, which is a sensitive secret store. It has to be encrypted, kept out of logs, and the key rotated.
  - If a user's refresh token is revoked in Zoho, our background Zoho jobs for that user fail until they sign in again. The worker surfaces these failures.

## Alternatives considered

- **Shared integration user for all writes:** simpler, but the owner chose per-user writes so Zoho's permissions and audit apply. Rejected for Phase 1. It may return for the Phase 2 AI agent (assumption A9).
- **JWT in localStorage:** easy to steal through XSS and hard to revoke. Rejected.
- **Microsoft SSO:** the owner chose Zoho accounts. Rejected.
