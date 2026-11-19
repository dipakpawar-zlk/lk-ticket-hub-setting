# ADR-0004: Request types as versioned JSON definitions with Zoho field mapping

**Status:** Accepted (design approved 2026-11-19) · **Date:** 2026-11-19

## Context

- Admins must be able to add new request types from a dashboard, define the form, and map answers to Zoho Lead fields, without any code change. [U]
- Editing a type must not change requests that were already raised with it (PRD E2).

## Decision

1. **Two tables:**
   - `request_types` holds the stable identity: key, name, active flag, built-in flag.
   - `request_type_versions` holds an immutable `definition` (JSONB) plus a version number.
   - Publishing creates a **new version**. Each request stores the `type_version_id` it was raised with.
2. **Definition shape** (validated by a Pydantic model on save and on publish). The example below shows every action kind in one definition. The field names and the `Lead_Status` value are illustrative only, and the real DNC value is picked by the admin.

```json
{
  "fields": [
    {"key": "street", "label": "Street", "input": "text", "required": true, "help": ""},
    {"key": "city",   "label": "City",   "input": "text", "required": true},
    {"key": "proof",  "label": "Evidence", "input": "file", "required": false,
     "accept": ["pdf","jpg","png"], "max_mb": 25, "multiple": true}
  ],
  "actions": [
    {"kind": "update_field", "from": "street", "zoho_field": "Street"},
    {"kind": "update_field", "from": "city",   "zoho_field": "City"},
    {"kind": "set_value",    "zoho_field": "Lead_Status", "value": "Do Not Contact"},
    {"kind": "attach_files", "from": "proof"}
  ]
}
```

   - Input types: `text`, `textarea`, `number`, `date`, `select` (with options), `file`.
   - Action kinds: `update_field`, `set_value` and `attach_files`. These are the three the owner described.
3. **Publish validation** (it uses the admin's token to read Zoho field metadata):
   - Every `zoho_field` exists on Leads and isn't read-only.
   - Each `set_value` value is a valid picklist entry, or valid for the field's data type.
   - Each `update_field` source input is compatible with the Zoho field's type (for example, a date input goes to a date field).
   - Every `from` refers to a defined field.
4. **Built-in types** (Address change, Do Not Contact, Evidence upload) are seeded by a migration as ordinary definitions with `is_builtin = true`.
   - Admins can edit them, which creates new versions, but can't delete them.
   - The DNC seed is created as a **draft** with no Lead Status value, so the admin must pick the value before it can be published. [U] The admin picks the DNC value.
5. **At Apply time:** all `update_field` and `set_value` actions are merged into **one Lead update call**, and each file becomes its own upload action (see ADR-0003).

## Consequences

- **Positive:**
  - New request types need no developer.
  - Old requests stay explainable, because their exact definition is kept.
  - Phase 2's AI agent can read the same definitions to know what a request type means.
- **Negative:**
  - The JSON definition needs careful validation and a good admin UI.
  - Very complex rules (for example "if X then also update Y") aren't supported, on purpose. We'd add a new action kind through an ADR if they're ever needed.

## Alternatives considered

- **One database column per field, or one table per type:** needs a code change and a migration for every new type. Rejected.
- **A generic rules engine:** too complex for the three action kinds we need. Rejected.
