# Fake Zoho (development only)

A small local stand-in for the Zoho APIs that LK Ticket Hub calls, so every feature
can be built and tested **without touching real Zoho** (see [ADR-0003](../docs/adr/0003-zoho-integration.md)).

- Used by: local development (`docker compose up`), CI, and end-to-end tests.
- Selected with `ZOHO_MODE=fake`. It is **never deployed**.
- Data lives in memory and resets on restart.
- Before UAT (Stage 5), its behaviour is checked against the real Zoho sandbox.

## Endpoints it imitates

| Real Zoho endpoint | Fake path | Added in |
|---|---|---|
| (service health) | `GET /health` | Stage 3 |
| Zoho Accounts OAuth: token (refresh-token grant) | `POST /oauth/v2/token` | Settings Zoho setup (ADR-0007) |
| Zoho Accounts OAuth: authorize, sign-in | `/oauth/v2/...` | Slice S1 |
| Current user and profile | `/crm/v.../users?type=CurrentUser` | Slice S1 |
| Leads search, get, update | `/crm/v.../Leads/...` | Slices S2–S3 |
| Tasks create/update (linked to Lead) | `/crm/v.../Tasks` | Slice S2 |
| Lead attachments upload | `/crm/v.../Leads/{id}/Attachments` | Slice S3 |
| Lead field metadata | `GET /crm/v6/settings/fields?module=Leads` | Settings slice 4 |

Exact Zoho API versions and paths are confirmed against Zoho's docs and the sandbox
when each slice is built.
