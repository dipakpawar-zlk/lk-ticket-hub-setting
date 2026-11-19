# ADR-0005: Evidence files behind a storage interface

**Status:** Accepted (design approved 2026-11-19) · **Date:** 2026-11-19

## Context

- Agents upload evidence files, which may contain sensitive personal or legal documents. [A]
- The files stay in our app until the team leader completes the request, and only then are they uploaded to the Lead in Zoho. (PRD B2 and C3)
- Hosting isn't decided yet.

## Decision

1. Add a small `Storage` interface with `put`, `get`, `delete` and `exists`. Today it has one implementation, **LocalDiskStorage**, which writes to a folder that git ignores.
   - An **S3-compatible** implementation (AWS S3, Azure Blob or MinIO) is added when hosting is chosen in Stage 6.
2. **File names on disk are random IDs**, never the customer's original file name. The original name, MIME type, size and SHA-256 hash are kept in the `attachments` table.
3. **Upload checks:**
   - Only allowed types: PDF, JPG and PNG by default, and request types can narrow this further.
   - The file's real content type is checked, not just its extension.
   - Size limit of 25 MB per file.
   - Virus scanning: [A], to be decided with hosting.
4. **Downloads always go through the API.** It checks the session and role, and serves the file with `Content-Disposition: attachment`. Files are never served directly from storage.
5. **Retention:** not decided yet. The PRD lists it as open. The design keeps it possible to purge files after N days without touching request records.

## Consequences

- **Positive:** no cloud dependency while we build. Moving to object storage later is one class plus configuration.
- **Negative:** local disk isn't suitable for production with more than one server. That's acceptable until Stage 6.
