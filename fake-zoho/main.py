"""Fake Zoho: a tiny local imitation of the Zoho APIs that LK Ticket Hub calls.

It exists so we can build and test every slice without touching real Zoho
(ADR-0003). It is NEVER deployed: only local dev, CI and end-to-end tests use it.

Each Stage 4 slice adds the endpoints it needs. See README.md for the list.

Run locally:  uv run uvicorn main:app --port 8001 --reload
"""

from typing import Any
from urllib.parse import parse_qs

from fastapi import FastAPI, Header, HTTPException, Query, Request

app = FastAPI(title="Fake Zoho (development only)", version="0.1.0")


@app.get("/health")
def health() -> dict[str, str]:
    return {"status": "ok", "service": "fake-zoho"}


def _picklist(*values: str) -> list[dict[str, str]]:
    return [{"actual_value": value, "display_value": value} for value in values]


# A few Lead fields in the shape Zoho's metadata API returns (made-up, no real data).
LEAD_FIELDS: list[dict[str, Any]] = [
    {
        "api_name": "First_Name",
        "field_label": "First Name",
        "data_type": "text",
        "read_only": False,
    },
    {"api_name": "Last_Name", "field_label": "Last Name", "data_type": "text", "read_only": False},
    {"api_name": "Email", "field_label": "Email", "data_type": "email", "read_only": False},
    {"api_name": "Mobile", "field_label": "Mobile", "data_type": "phone", "read_only": False},
    {"api_name": "Street", "field_label": "Street", "data_type": "text", "read_only": False},
    {"api_name": "City", "field_label": "City", "data_type": "text", "read_only": False},
    {"api_name": "State", "field_label": "State", "data_type": "text", "read_only": False},
    {"api_name": "Zip_Code", "field_label": "Zip Code", "data_type": "text", "read_only": False},
    {
        "api_name": "Annual_Revenue",
        "field_label": "Annual Revenue",
        "data_type": "currency",
        "read_only": False,
    },
    {
        "api_name": "Date_of_Birth",
        "field_label": "Date of Birth",
        "data_type": "date",
        "read_only": False,
    },
    {
        "api_name": "Lead_Status",
        "field_label": "Lead Status",
        "data_type": "picklist",
        "read_only": False,
        "pick_list_values": _picklist("Open", "Contacted", "Do Not Contact", "Closed"),
    },
    {
        "api_name": "Created_Time",
        "field_label": "Created Time",
        "data_type": "datetime",
        "read_only": True,
    },
]


@app.post("/oauth/v2/token")
async def token(request: Request) -> dict[str, Any]:
    """Zoho OAuth token endpoint, refresh-token grant only. Any non-empty credentials work."""
    form = {k: v[0] for k, v in parse_qs((await request.body()).decode()).items()}
    if form.get("grant_type") != "refresh_token":
        return {"error": "invalid_code"}  # Zoho answers 200 with an error body, too
    if not (form.get("client_id") and form.get("client_secret") and form.get("refresh_token")):
        return {"error": "invalid_client"}
    return {
        "access_token": "fake-access-token",
        "api_domain": "http://localhost:8001",
        "token_type": "Bearer",
        "expires_in": 3600,
    }


@app.get("/crm/v6/settings/fields")
def lead_fields(
    module: str = Query(),
    authorization: str | None = Header(default=None),
) -> dict[str, list[dict[str, Any]]]:
    """Lead field metadata (Zoho: GET /crm/v6/settings/fields?module=Leads). Needs a user token."""
    if not authorization or not authorization.startswith("Zoho-oauthtoken "):
        raise HTTPException(status_code=401, detail="INVALID_TOKEN")
    if module != "Leads":
        raise HTTPException(status_code=400, detail="INVALID_MODULE")
    return {"fields": LEAD_FIELDS}
