"""Read the Lead field list from Zoho CRM (used to check request types before they are published).

All Zoho calls go through `app/zoho/` (CLAUDE.md). The URL comes from settings (`ZOHO_API_URL`), so
development and tests talk to the fake Zoho and never to production (ADR-0003).
"""

from dataclasses import dataclass

import httpx

from app.config import get_settings
from app.errors import AppError

LEADS_MODULE = "Leads"


@dataclass(frozen=True)
class ZohoLeadField:
    api_name: str
    label: str
    type: str  # Zoho's data_type: text, picklist, integer, date, ...
    read_only: bool
    picklist: tuple[str, ...]


def parse_fields(payload: object) -> list[ZohoLeadField]:
    """Turn Zoho's `{ "fields": [...] }` answer into our own shape. Skips entries it can't read."""
    raw = payload.get("fields", []) if isinstance(payload, dict) else []
    fields: list[ZohoLeadField] = []
    for item in raw:
        if not isinstance(item, dict) or not isinstance(item.get("api_name"), str):
            continue
        picklist = tuple(
            str(entry["actual_value"])
            for entry in item.get("pick_list_values") or []
            if isinstance(entry, dict) and "actual_value" in entry
        )
        fields.append(
            ZohoLeadField(
                api_name=item["api_name"],
                label=str(item.get("field_label") or item["api_name"]),
                type=str(item.get("data_type") or "text"),
                read_only=bool(item.get("read_only", False)),
                picklist=picklist,
            )
        )
    return fields


def fetch_lead_fields(access_token: str) -> list[ZohoLeadField]:
    """Ask Zoho for the Lead fields, with the user's own token."""
    url = f"{get_settings().zoho_api_base}/crm/v6/settings/fields"
    try:
        response = httpx.get(
            url,
            params={"module": LEADS_MODULE},
            headers={"Authorization": f"Zoho-oauthtoken {access_token}"},
            timeout=10.0,
        )
    except httpx.HTTPError:
        raise AppError(
            502, "zoho_unavailable", "Zoho can't be reached right now. Try again soon."
        ) from None
    if response.status_code in (401, 403) and "OAUTH_SCOPE_MISMATCH" in response.text:
        raise AppError(
            502,
            "zoho_scope_missing",
            "The Zoho connection doesn't have permission to read Lead fields. "
            "Ask an administrator to add the field-metadata read scope.",
        )
    if response.status_code in (401, 403):
        raise AppError(
            502,
            "zoho_permission_denied",
            "Zoho says your account can't read the Lead fields. Sign in again or ask a Zoho admin.",
        )
    if response.status_code != 200:
        raise AppError(502, "zoho_error", "Zoho answered with an error. Try again soon.")
    return parse_fields(response.json())
