# ADR-0007: A configured Zoho connection, for read-only metadata only

**Status:** Accepted (requested by the owner, for the Settings request-type checks) · **Date:** 2026-12-06

## Context

- Publishing a request type must be checked against Zoho's live Lead fields (ADR-0004 §3).
- ADR-0002 and ADR-0003 say every Zoho call runs with the signed-in user's own token. Sign-in is built last, so right now no user token exists, and Lead-field checks can only be mocked.
- The owner has a Zoho OAuth connection (client ID, client secret, refresh token) and wants the Settings module to use it.
- `CLAUDE.md` forbids a shared or service token without an ADR.

## Decision

1. **A configured connection exists, and it is read-only metadata only.** It is used for exactly one thing: reading Lead field metadata (`GET /crm/v6/settings/fields?module=Leads`). `ZohoTokenProvider.access_token_for(user, purpose="read_metadata")` refuses every other purpose. Lead updates, Task writes and attachment uploads are NOT allowed with it. Those stay per-user (ADR-0002, ADR-0003) and are built with sign-in.
2. **Where the secrets live:** `ZOHO_CLIENT_ID`, `ZOHO_CLIENT_SECRET` and `ZOHO_REFRESH_TOKEN` are read from the environment or from a private file outside the repository, `C:\LK-Private-Secrets\lk-ticket-hub\secrets.env`. The backend loads it once, when it starts, into `SecretStr` fields. The code only names that path. It never copies, writes or prints the file's contents, and tests never open it.
3. **Refreshing:** the backend exchanges the refresh token for a short-lived access token at `<ZOHO_ACCOUNTS_URL>/oauth/v2/token`. The access token is kept only in memory and is renewed two minutes before it expires. The authorization code, the old access token and browser cookies are not stored anywhere.
4. **Where calls go:** `ZOHO_API_DOMAIN` (the `api_domain` Zoho returned), falling back to `ZOHO_API_URL`. In `fake` mode it is the local fake Zoho.
5. **Failure handling:** missing settings answer 503 naming only the variable names. Rejected credentials, an unreachable Zoho, a Zoho error and a missing scope each give one plain answer (502). Zoho's own error text and every secret value are kept out of logs, exceptions and API responses. HTTP client logging is limited to warnings.
6. **Who can trigger it:** only signed-in users with `settings.view`, as before. The connection is not a way to sign in, and it does not change any authorization rule.

## Consequences

- **Positive:** Lead-field checks can work against real Zoho before sign-in exists. Secrets never enter the repository or the browser.
- **Negative:** one shared connection does the metadata reads, so Zoho's audit trail shows the owner's connection, not each admin. Field writability for a particular user's profile is not checked until per-user tokens exist.
- **Still true:** nothing here weakens sign-in. Without sign-in every Settings call is still 401.

## Alternatives considered

- **Wait for per-user tokens:** safest, but request-type publishing could not be tried against real Zoho until the last slice. Rejected by the owner.
- **A general shared token for all Zoho calls:** violates ADR-0002 and ADR-0003. Rejected.
- **Storing the token in the database:** more places for a secret to leak. Rejected for now.
