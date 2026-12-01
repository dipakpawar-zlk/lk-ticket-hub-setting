# Architecture Decision Records (ADRs)

An **ADR** is a short note recording one important technical decision: the situation, what we chose, what we gave up, and what we considered instead.

**Why keep them**
- Six months from now, someone (you, a teammate, or Claude) will ask "why did we do it this way?". The ADR answers that question.
- ADRs stop us from quietly re-arguing settled decisions.

**Rules**
- One decision per file, numbered in order: `NNNN-short-title.md`.
- Status is one of: `Proposed` → `Accepted` → (later, maybe) `Superseded by ADR-NNNN`.
- Never edit an accepted ADR's decision. To change direction, write a new ADR that supersedes it.

| # | Decision | Status |
|---|---|---|
| [0001](0001-tech-stack.md) | Tech stack: FastAPI + PostgreSQL + React/Vite/TS, Docker Compose | Accepted |
| [0002](0002-auth-zoho-oauth.md) | Sign-in with Zoho OAuth; server-side sessions; admin-confirmed roles | Accepted |
| [0003](0003-zoho-integration.md) | Zoho writes as each user, through an outbox for reliability; fake Zoho for development | Accepted |
| [0004](0004-configurable-request-types.md) | Request types as versioned JSON definitions with Zoho field mapping | Accepted |
| [0005](0005-evidence-file-storage.md) | Evidence files behind a storage interface: local disk now, object storage in production | Accepted |
| [0006](0006-settings-roles-approvals-invites.md) | Settings: three roles, change approvals, invites, server-side permissions | Accepted |
| [0007](0007-zoho-configured-connection.md) | A configured Zoho connection, for read-only metadata only | Accepted |

ADRs 0001 to 0005 were accepted when the owner approved the Stage 2 design on 2026-11-19. ADR-0006 was accepted on 2026-12-01.
