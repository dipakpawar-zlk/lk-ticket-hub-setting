"""Settings -> Request types: create, draft, check against Zoho, publish, activate, permissions."""

import uuid
from collections.abc import Callable, Iterator
from typing import Any

import pytest
import respx
from fastapi.testclient import TestClient
from httpx import Response
from sqlalchemy import select
from sqlalchemy.orm import Session, sessionmaker

from app.config import get_settings
from app.models import AuditLog, RequestType, RequestTypeVersion, Role, User, ZohoFieldCache
from tests.settings_app import client_for

MakeUser = Callable[..., User]
BASE = "/api/v1/admin/request-types"


def _zoho_field(
    api_name: str, data_type: str, *, read_only: bool = False, picklist: list[str] | None = None
) -> dict[str, Any]:
    field: dict[str, Any] = {
        "api_name": api_name,
        "field_label": api_name.replace("_", " "),
        "data_type": data_type,
        "read_only": read_only,
    }
    if picklist:
        field["pick_list_values"] = [{"actual_value": v, "display_value": v} for v in picklist]
    return field


ZOHO_FIELDS = [
    _zoho_field("Street", "text"),
    _zoho_field("City", "text"),
    _zoho_field("Mobile", "phone"),
    _zoho_field("Annual_Revenue", "currency"),
    _zoho_field("Date_of_Birth", "date"),
    _zoho_field("Lead_Status", "picklist", picklist=["Open", "Do Not Contact"]),
    _zoho_field("Created_Time", "datetime", read_only=True),
]


@pytest.fixture
def zoho() -> Iterator[respx.MockRouter]:
    """A stand-in for the fake Zoho. Nothing here reaches a real network."""
    url = f"{get_settings().zoho_api_url}/crm/v6/settings/fields"
    with respx.mock(assert_all_called=False) as router:
        router.get(url).mock(return_value=Response(200, json={"fields": ZOHO_FIELDS}))
        yield router


def _field(key: str, input_: str = "text", **extra: Any) -> dict[str, Any]:
    return {"key": key, "label": key.title(), "input": input_, **extra}


GOOD = {
    "fields": [_field("street"), _field("city"), _field("proof", "file", multiple=True)],
    "actions": [
        {"kind": "update_field", "from": "street", "zoho_field": "Street"},
        {"kind": "update_field", "from": "city", "zoho_field": "City"},
        {"kind": "attach_files", "from": "proof"},
    ],
}


def _as(factory: sessionmaker[Session], make_user: MakeUser, role: Role = Role.ADMIN) -> TestClient:
    client, who = client_for(factory, with_zoho=True)
    who.user_id = make_user(role).id
    return client


def _create(
    client: TestClient, key: str = "name_change", name: str = "Name change"
) -> dict[str, Any]:
    response = client.post(BASE, json={"key": key, "name": name, "description": "d"})
    assert response.status_code == 201, response.text
    body: dict[str, Any] = response.json()
    return body


def _draft(client: TestClient, type_id: str, definition: dict[str, Any]) -> Any:
    return client.put(f"{BASE}/{type_id}/draft", json={"definition": definition})


def _audit_actions(factory: sessionmaker[Session]) -> list[str]:
    with factory() as session:
        return [e.action for e in session.scalars(select(AuditLog).order_by(AuditLog.id))]


# --- permissions --------------------------------------------------------------------------


@pytest.mark.parametrize(
    ("role", "status"), [(Role.ADMIN, 200), (Role.TEAM_LEAD, 200), (Role.AGENT, 403)]
)
def test_listing_needs_settings_view(
    session_factory: sessionmaker[Session], make_user: MakeUser, role: Role, status: int
) -> None:
    assert _as(session_factory, make_user, role).get(BASE).status_code == status


@pytest.mark.parametrize("role", [Role.TEAM_LEAD, Role.AGENT])
def test_only_admins_change_request_types_directly(
    session_factory: sessionmaker[Session], make_user: MakeUser, zoho: respx.MockRouter, role: Role
) -> None:
    admin_client = _as(session_factory, make_user)
    created = _create(admin_client)
    _draft(admin_client, created["id"], GOOD)
    client = _as(session_factory, make_user, role)
    type_id = created["id"]

    calls = [
        client.post(BASE, json={"key": "x", "name": "X"}),
        client.put(f"{BASE}/{type_id}/draft", json={"definition": GOOD}),
        client.post(f"{BASE}/{type_id}/publish"),
        client.post(f"{BASE}/{type_id}/activate"),
        client.post(f"{BASE}/{type_id}/deactivate"),
    ]

    assert [c.status_code for c in calls] == [403] * 5
    assert all(c.json()["error"]["code"] == "permission_denied" for c in calls)
    detail = admin_client.get(f"{BASE}/{type_id}").json()
    assert detail["current_version"] is None and detail["has_draft"] is True


def test_a_demoted_admin_cannot_publish_on_the_next_request(
    session_factory: sessionmaker[Session], make_user: MakeUser, zoho: respx.MockRouter
) -> None:
    client, who = client_for(session_factory, with_zoho=True)
    admin = make_user(Role.ADMIN)
    who.user_id = admin.id
    created = _create(client)
    _draft(client, created["id"], GOOD)
    with session_factory() as session:
        row = session.get(User, admin.id)
        assert row is not None
        row.role = Role.TEAM_LEAD
        session.commit()

    assert client.post(f"{BASE}/{created['id']}/publish").status_code == 403


# --- create and read ----------------------------------------------------------------------


def test_create_starts_inactive_with_an_empty_draft_and_is_audited(
    session_factory: sessionmaker[Session], make_user: MakeUser
) -> None:
    client = _as(session_factory, make_user)

    created = _create(client)

    assert created["is_active"] is False and created["current_version"] is None
    assert created["has_draft"] is True and created["draft"] == {"fields": [], "actions": []}
    assert _audit_actions(session_factory) == ["request_type.created"]
    assert [t["key"] for t in client.get(BASE).json()] == ["name_change"]


@pytest.mark.parametrize(
    "body",
    [
        {"key": "Bad Key", "name": "X"},
        {"key": "x", "name": ""},
        {"name": "X"},
        {"key": "1x", "name": "X"},
    ],
)
def test_create_validates_the_key_and_name(
    session_factory: sessionmaker[Session], make_user: MakeUser, body: dict[str, str]
) -> None:
    response = _as(session_factory, make_user).post(BASE, json=body)

    assert response.status_code == 400


def test_a_duplicate_key_is_rejected(
    session_factory: sessionmaker[Session], make_user: MakeUser
) -> None:
    client = _as(session_factory, make_user)
    _create(client)

    response = client.post(BASE, json={"key": "name_change", "name": "Another"})

    assert response.status_code == 409 and response.json()["error"]["code"] == "key_in_use"


def test_unknown_type_is_404(session_factory: sessionmaker[Session], make_user: MakeUser) -> None:
    client = _as(session_factory, make_user)

    assert client.get(f"{BASE}/{uuid.uuid4()}").status_code == 404
    assert client.put(f"{BASE}/{uuid.uuid4()}/draft", json={"definition": GOOD}).status_code == 404


# --- drafts (shape validation only) ---------------------------------------------------------


def test_save_draft_stores_it_and_audits_before_and_after(
    session_factory: sessionmaker[Session], make_user: MakeUser
) -> None:
    client = _as(session_factory, make_user)
    created = _create(client)

    response = client.put(
        f"{BASE}/{created['id']}/draft",
        json={"name": "Legal name change", "description": "New", "definition": GOOD},
    )

    assert response.status_code == 200
    body = response.json()
    assert (
        body["name"] == "Legal name change" and body["field_count"] == 3
    )  # the list shows the draft until a version is published
    assert body["draft"]["fields"][0]["key"] == "street"
    assert body["draft"]["actions"][2] == {"kind": "attach_files", "from": "proof"}
    assert _audit_actions(session_factory) == ["request_type.created", "request_type.draft_saved"]


@pytest.mark.parametrize(
    "definition",
    [
        {"fields": [_field("a"), _field("a")], "actions": []},
        {
            "fields": [_field("a")],
            "actions": [{"kind": "update_field", "from": "missing", "zoho_field": "Street"}],
        },
        {
            "fields": [_field("f", "file")],
            "actions": [{"kind": "update_field", "from": "f", "zoho_field": "Street"}],
        },
        {"fields": [_field("a")], "actions": [{"kind": "attach_files", "from": "a"}]},
        {"fields": [_field("s", "select")], "actions": []},
        {"fields": [_field("s", "select", options=["a", "a"])], "actions": []},
        {"fields": [_field("a", "color")], "actions": []},
        {"fields": [_field("Bad Key")], "actions": []},
        {"fields": [], "actions": [{"kind": "explode", "zoho_field": "Street"}]},
        {"fields": [], "actions": [{"kind": "set_value", "zoho_field": "Street"}]},
        {"fields": [], "actions": [], "extra": 1},
    ],
)
def test_a_badly_shaped_draft_is_400_and_not_saved(
    session_factory: sessionmaker[Session], make_user: MakeUser, definition: dict[str, Any]
) -> None:
    client = _as(session_factory, make_user)
    created = _create(client)

    response = _draft(client, created["id"], definition)

    assert response.status_code == 400
    assert client.get(f"{BASE}/{created['id']}").json()["draft"] == {"fields": [], "actions": []}


def test_a_draft_can_be_incomplete_until_it_is_published(
    session_factory: sessionmaker[Session], make_user: MakeUser
) -> None:
    """A set_value with no value is fine in a draft (the Do Not Contact seed is like that)."""
    client = _as(session_factory, make_user)
    created = _create(client)

    incomplete = {
        "fields": [],
        "actions": [{"kind": "set_value", "zoho_field": "Lead_Status", "value": ""}],
    }

    assert _draft(client, created["id"], incomplete).status_code == 200


# --- checking and publishing against Zoho -----------------------------------------------------


def test_validate_reports_each_problem_without_publishing(
    session_factory: sessionmaker[Session], make_user: MakeUser, zoho: respx.MockRouter
) -> None:
    client = _as(session_factory, make_user)
    created = _create(client)
    bad = {
        "fields": [_field("n", "number"), _field("t"), _field("d", "date")],
        "actions": [
            {"kind": "update_field", "from": "t", "zoho_field": "Nope"},
            {"kind": "update_field", "from": "t", "zoho_field": "Created_Time"},
            {"kind": "update_field", "from": "n", "zoho_field": "Mobile"},
            {"kind": "update_field", "from": "d", "zoho_field": "Date_of_Birth"},
            {"kind": "update_field", "from": "t", "zoho_field": "Street"},
            {"kind": "set_value", "zoho_field": "Lead_Status", "value": "Banana"},
            {"kind": "set_value", "zoho_field": "Mobile", "value": ""},
            {"kind": "set_value", "zoho_field": "Annual_Revenue", "value": "lots"},
            {"kind": "update_field", "from": "t", "zoho_field": "Street"},
        ],
    }
    _draft(client, created["id"], bad)

    result = client.post(f"{BASE}/{created['id']}/validate").json()

    assert result["ok"] is False
    codes = [(p["code"], p["action_index"]) for p in result["problems"]]
    assert codes == [
        ("unknown_zoho_field", 0),
        ("read_only_field", 1),
        ("type_mismatch", 1),
        ("type_mismatch", 2),
        ("invalid_value", 5),
        ("duplicate_target", 6),
        ("empty_value", 6),
        ("invalid_value", 7),
        ("duplicate_target", 8),
    ]
    assert client.get(f"{BASE}/{created['id']}").json()["current_version"] is None


def test_validate_says_ok_for_a_good_draft_and_a_team_leader_may_check_it(
    session_factory: sessionmaker[Session], make_user: MakeUser, zoho: respx.MockRouter
) -> None:
    admin_client = _as(session_factory, make_user)
    created = _create(admin_client)
    _draft(admin_client, created["id"], GOOD)

    result = _as(session_factory, make_user, Role.TEAM_LEAD).post(
        f"{BASE}/{created['id']}/validate"
    )

    assert result.json() == {"ok": True, "problems": []}


def test_validate_needs_a_draft(
    session_factory: sessionmaker[Session], make_user: MakeUser, zoho: respx.MockRouter
) -> None:
    client = _as(session_factory, make_user)
    created = _create(client)
    _draft(client, created["id"], GOOD)
    # Publish clears the draft.
    assert client.post(f"{BASE}/{created['id']}/publish").status_code == 200

    response = client.post(f"{BASE}/{created['id']}/validate")

    assert response.status_code == 409 and response.json()["error"]["code"] == "no_draft"


def test_publish_with_problems_is_400_lists_them_and_creates_nothing(
    session_factory: sessionmaker[Session], make_user: MakeUser, zoho: respx.MockRouter
) -> None:
    client = _as(session_factory, make_user)
    created = _create(client)
    _draft(client, created["id"], {"fields": [], "actions": []})

    response = client.post(f"{BASE}/{created['id']}/publish")

    assert response.status_code == 400
    error = response.json()["error"]
    assert error["code"] == "publish_validation_failed"
    assert [p["code"] for p in error["details"]["problems"]] == ["no_actions"]
    detail = client.get(f"{BASE}/{created['id']}").json()
    assert detail["current_version"] is None and detail["has_draft"] is True
    assert "request_type.published" not in _audit_actions(session_factory)


def test_publish_creates_version_one_clears_the_draft_and_audits(
    session_factory: sessionmaker[Session], make_user: MakeUser, zoho: respx.MockRouter
) -> None:
    client, who = client_for(session_factory, with_zoho=True)
    admin = make_user(Role.ADMIN)
    who.user_id = admin.id
    created = _create(client)
    _draft(client, created["id"], GOOD)

    response = client.post(f"{BASE}/{created['id']}/publish")

    assert response.status_code == 200
    body = response.json()
    assert body["current_version"] == 1 and body["has_draft"] is False and body["draft"] is None
    assert body["current_definition"]["actions"][0] == {
        "kind": "update_field",
        "from": "street",
        "zoho_field": "Street",
    }
    assert [v["version"] for v in body["versions"]] == [1]
    assert body["versions"][0]["published_by"] == str(admin.id)
    assert (body["field_count"], body["actions_summary"]) == (
        3,
        "Update 2 Lead fields, Attach files to Lead",
    )
    assert _audit_actions(session_factory)[-1] == "request_type.published"


def test_publishing_again_makes_a_new_version_and_old_versions_stay_the_same(
    session_factory: sessionmaker[Session], make_user: MakeUser, zoho: respx.MockRouter
) -> None:
    client = _as(session_factory, make_user)
    created = _create(client)
    _draft(client, created["id"], GOOD)
    client.post(f"{BASE}/{created['id']}/publish")
    changed = {**GOOD, "actions": GOOD["actions"][:1]}
    _draft(client, created["id"], changed)

    second = client.post(f"{BASE}/{created['id']}/publish").json()

    assert second["current_version"] == 2
    assert [v["version"] for v in second["versions"]] == [2, 1]
    with session_factory() as session:
        stored = {
            v.version: v.definition for v in session.scalars(select(RequestTypeVersion)).all()
        }
    assert (
        len(stored[1]["actions"]) == 3 and len(stored[2]["actions"]) == 1
    )  # version 1 is unchanged


def test_publish_without_a_draft_is_409(
    session_factory: sessionmaker[Session], make_user: MakeUser, zoho: respx.MockRouter
) -> None:
    client = _as(session_factory, make_user)
    created = _create(client)
    _draft(client, created["id"], GOOD)
    client.post(f"{BASE}/{created['id']}/publish")

    response = client.post(f"{BASE}/{created['id']}/publish")

    assert response.status_code == 409 and response.json()["error"]["code"] == "no_draft"


# --- activate and deactivate -------------------------------------------------------------------


def test_activate_needs_a_published_version_then_toggles_with_audit(
    session_factory: sessionmaker[Session], make_user: MakeUser, zoho: respx.MockRouter
) -> None:
    client = _as(session_factory, make_user)
    created = _create(client)
    refused = client.post(f"{BASE}/{created['id']}/activate")
    assert refused.status_code == 409 and refused.json()["error"]["code"] == "not_published"
    _draft(client, created["id"], GOOD)
    client.post(f"{BASE}/{created['id']}/publish")

    on = client.post(f"{BASE}/{created['id']}/activate").json()
    off = client.post(f"{BASE}/{created['id']}/deactivate").json()
    again = client.post(f"{BASE}/{created['id']}/deactivate")

    assert (on["is_active"], off["is_active"], again.status_code) == (True, False, 200)
    assert _audit_actions(session_factory)[-2:] == [
        "request_type.activated",
        "request_type.deactivated",
    ]


def test_a_deactivated_type_keeps_its_versions(
    session_factory: sessionmaker[Session], make_user: MakeUser, zoho: respx.MockRouter
) -> None:
    client = _as(session_factory, make_user)
    created = _create(client)
    _draft(client, created["id"], GOOD)
    client.post(f"{BASE}/{created['id']}/publish")
    client.post(f"{BASE}/{created['id']}/activate")

    off = client.post(f"{BASE}/{created['id']}/deactivate").json()

    assert off["is_active"] is False and off["current_version"] == 1


# --- Zoho Lead fields ---------------------------------------------------------------------------


def test_lead_fields_are_listed_and_cached(
    session_factory: sessionmaker[Session], make_user: MakeUser, zoho: respx.MockRouter
) -> None:
    client = _as(session_factory, make_user, Role.TEAM_LEAD)

    first = client.get("/api/v1/admin/zoho/lead-fields")
    second = client.get("/api/v1/admin/zoho/lead-fields")
    refreshed = client.get("/api/v1/admin/zoho/lead-fields?refresh=true")

    assert first.status_code == 200
    status_field = next(f for f in first.json() if f["api_name"] == "Lead_Status")
    assert status_field["type"] == "picklist" and status_field["picklist"] == [
        "Open",
        "Do Not Contact",
    ]
    assert next(f for f in first.json() if f["api_name"] == "Created_Time")["read_only"] is True
    assert second.json() == first.json() and refreshed.json() == first.json()
    assert zoho.calls.call_count == 2  # the second read came from the cache
    with session_factory() as session:
        assert session.get(ZohoFieldCache, "Leads") is not None


def test_agents_cannot_read_lead_fields(
    session_factory: sessionmaker[Session], make_user: MakeUser, zoho: respx.MockRouter
) -> None:
    assert (
        _as(session_factory, make_user, Role.AGENT)
        .get("/api/v1/admin/zoho/lead-fields")
        .status_code
        == 403
    )
    assert zoho.calls.call_count == 0


def test_without_a_zoho_token_zoho_is_not_called_and_the_answer_is_clear(
    session_factory: sessionmaker[Session], make_user: MakeUser, zoho: respx.MockRouter
) -> None:
    """Sign-in is built last, so the real token provider has no token. No workaround exists."""
    client, who = client_for(session_factory)  # the real, unavailable token provider
    who.user_id = make_user(Role.ADMIN).id
    created = _create(client)
    _draft(client, created["id"], GOOD)

    for call in (
        client.get("/api/v1/admin/zoho/lead-fields"),
        client.post(f"{BASE}/{created['id']}/validate"),
        client.post(f"{BASE}/{created['id']}/publish"),
    ):
        assert call.status_code == 503
        assert call.json()["error"]["code"] == "zoho_not_connected"
    assert zoho.calls.call_count == 0
    assert client.get(f"{BASE}/{created['id']}").json()["current_version"] is None


@pytest.mark.parametrize(
    ("zoho_status", "code"),
    [(401, "zoho_permission_denied"), (403, "zoho_permission_denied"), (500, "zoho_error")],
)
def test_zoho_errors_become_plain_502s(
    session_factory: sessionmaker[Session], make_user: MakeUser, zoho_status: int, code: str
) -> None:
    url = f"{get_settings().zoho_api_url}/crm/v6/settings/fields"
    client = _as(session_factory, make_user)
    with respx.mock() as router:
        router.get(url).mock(return_value=Response(zoho_status, json={"code": "X"}))
        response = client.get("/api/v1/admin/zoho/lead-fields")

    assert response.status_code == 502 and response.json()["error"]["code"] == code


def test_an_unreachable_zoho_is_a_502(
    session_factory: sessionmaker[Session], make_user: MakeUser
) -> None:
    import httpx

    url = f"{get_settings().zoho_api_url}/crm/v6/settings/fields"
    client = _as(session_factory, make_user)
    with respx.mock() as router:
        router.get(url).mock(side_effect=httpx.ConnectError("down"))
        response = client.get("/api/v1/admin/zoho/lead-fields")

    assert response.status_code == 502 and response.json()["error"]["code"] == "zoho_unavailable"


def test_the_only_zoho_url_used_is_the_configured_one(
    session_factory: sessionmaker[Session], make_user: MakeUser, zoho: respx.MockRouter
) -> None:
    client = _as(session_factory, make_user)

    client.get("/api/v1/admin/zoho/lead-fields")

    request = zoho.calls.last.request
    assert str(request.url).startswith(get_settings().zoho_api_url)
    assert request.headers["Authorization"] == "Zoho-oauthtoken test-token"  # the user's token
    assert get_settings().zoho_mode.value == "fake"


def test_the_type_table_has_no_rows_until_created(session_factory: sessionmaker[Session]) -> None:
    with session_factory() as session:
        assert session.scalars(select(RequestType)).all() == []


# --- review fixes: concurrent edits and the list query ------------------------------------------


def test_a_draft_save_over_someone_elses_change_is_refused(
    session_factory: sessionmaker[Session], make_user: MakeUser
) -> None:
    client = _as(session_factory, make_user)
    created = _create(client)
    loaded_token = client.get(f"{BASE}/{created['id']}").json()["token"]
    other = {"fields": [_field("a")], "actions": []}
    first = client.put(
        f"{BASE}/{created['id']}/draft", json={"definition": other, "token": loaded_token}
    )
    assert first.status_code == 200

    stale = client.put(
        f"{BASE}/{created['id']}/draft", json={"definition": GOOD, "token": loaded_token}
    )
    fresh = client.put(
        f"{BASE}/{created['id']}/draft",
        json={"definition": GOOD, "token": first.json()["token"]},
    )

    assert stale.status_code == 409 and stale.json()["error"]["code"] == "draft_conflict"
    assert fresh.status_code == 200
    assert client.get(f"{BASE}/{created['id']}").json()["draft"]["fields"][0]["key"] == "street"


def test_the_list_loads_all_current_versions_in_one_query(
    session_factory: sessionmaker[Session], make_user: MakeUser, zoho: respx.MockRouter
) -> None:
    from sqlalchemy import event

    client = _as(session_factory, make_user)
    for n in range(4):
        created = _create(client, key=f"type_{n}", name=f"Type {n}")
        _draft(client, created["id"], GOOD)
        client.post(f"{BASE}/{created['id']}/publish")
    seen: list[str] = []
    engine = session_factory.kw["bind"]

    def count(conn: Any, cursor: Any, statement: str, *rest: Any) -> None:
        if "FROM request_type_versions" in statement:
            seen.append(statement)

    event.listen(engine, "before_cursor_execute", count)
    try:
        listed = client.get(BASE).json()
    finally:
        event.remove(engine, "before_cursor_execute", count)

    assert [t["current_version"] for t in listed] == [1, 1, 1, 1]
    assert len(seen) == 1
