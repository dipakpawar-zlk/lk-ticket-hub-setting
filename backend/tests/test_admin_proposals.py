"""Settings -> Approvals: a Team Leader proposes, a Main Admin approves or rejects."""

import uuid
from collections.abc import Callable, Iterator
from typing import Any

import httpx
import pytest
import respx
from fastapi.testclient import TestClient
from httpx import Response
from sqlalchemy import select
from sqlalchemy.orm import Session, sessionmaker

from app.config import get_settings
from app.models import AuditLog, ChangeProposal, RequestTypeVersion, Role, User
from tests.settings_app import client_for

MakeUser = Callable[..., User]
PROPOSALS = "/api/v1/admin/proposals"
SETTINGS = "/api/v1/admin/settings"
TYPES = "/api/v1/admin/request-types"

NEW_SETTINGS: dict[str, Any] = {
    "sla": {"value": 2, "unit": "business_days"},
    "business_hours": {"days": ["mon", "tue", "wed"], "start": "08:00", "end": "16:00"},
    "timezone": "Asia/Manila",
    "holidays": ["2026-12-25"],
}


def _zoho_field(name: str, kind: str = "text", *, read_only: bool = False) -> dict[str, Any]:
    return {"api_name": name, "field_label": name, "data_type": kind, "read_only": read_only}


ZOHO_FIELDS = [_zoho_field("Street"), _zoho_field("City")]


@pytest.fixture
def zoho() -> Iterator[respx.MockRouter]:
    url = f"{get_settings().zoho_api_url}/crm/v6/settings/fields"
    with respx.mock(assert_all_called=False) as router:
        router.get(url).mock(return_value=Response(200, json={"fields": ZOHO_FIELDS}))
        yield router


class World:
    """An admin, two team leaders and an agent sharing one database."""

    def __init__(self, factory: sessionmaker[Session], make_user: MakeUser) -> None:
        self.factory = factory
        self.users = {
            "admin": make_user(Role.ADMIN),
            "lead": make_user(Role.TEAM_LEAD),
            "lead2": make_user(Role.TEAM_LEAD),
            "agent": make_user(Role.AGENT),
        }
        self.clients: dict[str, TestClient] = {}
        for name, user in self.users.items():
            client, who = client_for(factory, with_zoho=True)
            who.user_id = user.id
            self.clients[name] = client

    def __getitem__(self, name: str) -> TestClient:
        return self.clients[name]

    def change_role(self, name: str, role: Role) -> None:
        with self.factory() as session:
            row = session.get(User, self.users[name].id)
            assert row is not None
            row.role = role
            session.commit()

    def audit(self) -> list[AuditLog]:
        with self.factory() as session:
            return list(session.scalars(select(AuditLog).order_by(AuditLog.id)))

    def proposal(self, proposal_id: str) -> ChangeProposal:
        with self.factory() as session:
            row = session.get(ChangeProposal, uuid.UUID(proposal_id))
            assert row is not None
            return row


@pytest.fixture
def world(session_factory: sessionmaker[Session], make_user: MakeUser) -> World:
    return World(session_factory, make_user)


def _propose_settings(world: World, who: str = "lead", values: dict[str, Any] | None = None) -> Any:
    return world[who].post(
        PROPOSALS,
        json={
            "entity_type": "settings",
            "action": "update",
            "payload": NEW_SETTINGS if values is None else values,
        },
    )


def _field(key: str) -> dict[str, Any]:
    return {"key": key, "label": key.title(), "input": "text"}


GOOD_DEFINITION = {
    "fields": [_field("street")],
    "actions": [{"kind": "update_field", "from": "street", "zoho_field": "Street"}],
}


def _new_type(world: World, key: str = "name_change") -> str:
    response = world["admin"].post(TYPES, json={"key": key, "name": "Name change"})
    assert response.status_code == 201
    return str(response.json()["id"])


def _propose_type(
    world: World, action: str, type_id: str, payload: dict[str, Any] | None = None
) -> Any:
    return world["lead"].post(
        PROPOSALS,
        json={
            "entity_type": "request_type",
            "action": action,
            "entity_id": type_id,
            "payload": payload or {},
        },
    )


# --- who may do what ----------------------------------------------------------------------------


def test_only_team_leaders_propose_and_only_admins_decide(world: World) -> None:
    proposal_id = _propose_settings(world).json()["id"]
    reasons = {"reason": "no"}

    propose = {n: _propose_settings(world, n).status_code for n in ("admin", "agent", "lead2")}
    approve = {
        n: world[n].post(f"{PROPOSALS}/{proposal_id}/approve").status_code
        for n in ("lead", "agent")
    }
    reject = {
        n: world[n].post(f"{PROPOSALS}/{proposal_id}/reject", json=reasons).status_code
        for n in ("lead", "agent")
    }
    listing = {n: world[n].get(PROPOSALS).status_code for n in ("admin", "lead", "agent")}

    assert propose == {"admin": 403, "agent": 403, "lead2": 201}
    assert approve == {"lead": 403, "agent": 403} and reject == {"lead": 403, "agent": 403}
    assert listing == {"admin": 200, "lead": 200, "agent": 403}
    assert world.proposal(proposal_id).status.value == "pending"


def test_role_changes_take_effect_on_the_next_request(world: World) -> None:
    proposal_id = _propose_settings(world).json()["id"]

    world.change_role("lead", Role.AGENT)
    assert _propose_settings(world, "lead").status_code == 403
    assert world["lead"].get(PROPOSALS).status_code == 403

    world.change_role("admin", Role.TEAM_LEAD)
    assert world["admin"].post(f"{PROPOSALS}/{proposal_id}/approve").status_code == 403
    assert (
        world["admin"].post(f"{PROPOSALS}/{proposal_id}/reject", json={"reason": "x"}).status_code
        == 403
    )
    assert world.proposal(proposal_id).status.value == "pending"


def test_writes_need_the_csrf_header(world: World) -> None:
    response = world["lead"].post(
        PROPOSALS,
        json={"entity_type": "settings", "action": "update", "payload": NEW_SETTINGS},
        headers={"X-Requested-With": ""},
    )

    assert response.status_code == 403 and response.json()["error"]["code"] == "csrf_header_missing"


# --- settings proposals -------------------------------------------------------------------------


def test_a_proposal_changes_nothing_until_it_is_approved(world: World) -> None:
    created = _propose_settings(world)

    assert created.status_code == 201
    body = created.json()
    assert (body["status"], body["action"], body["summary"]) == (
        "pending",
        "update",
        "Change SLA and business hours",
    )
    assert body["proposed_by"]["id"] == str(world.users["lead"].id)
    assert body["reviewed_by"] is None and body["reviewed_at"] is None
    assert world["admin"].get(SETTINGS).json()["is_default"] is True
    assert [e.action for e in world.audit()] == ["proposal.created"]


def test_approving_applies_the_change_records_the_reviewer_and_audits_everything(
    world: World,
) -> None:
    proposal_id = _propose_settings(world).json()["id"]

    response = world["admin"].post(
        f"{PROPOSALS}/{proposal_id}/approve", headers={"X-Request-ID": "ap1"}
    )

    assert response.status_code == 200
    body = response.json()
    assert body["status"] == "approved" and body["reviewed_by"]["id"] == str(
        world.users["admin"].id
    )
    assert body["reviewed_at"] is not None
    saved = world["admin"].get(SETTINGS).json()
    assert (
        saved["sla"] == NEW_SETTINGS["sla"]
        and saved["timezone"] == "Asia/Manila"
        and saved["is_default"] is False
    )
    entries = world.audit()
    assert [e.action for e in entries] == [
        "proposal.created",
        "settings.updated",
        "proposal.approved",
    ]
    applied, approved = entries[1], entries[2]
    assert applied.actor_user_id == world.users["admin"].id  # the Main Admin applied it
    assert approved.after is not None and approved.after["proposed_by"] == str(
        world.users["lead"].id
    )
    assert applied.correlation_id == approved.correlation_id == "ap1"


def test_a_second_decision_on_the_same_proposal_is_refused(world: World) -> None:
    proposal_id = _propose_settings(world).json()["id"]
    world["admin"].post(f"{PROPOSALS}/{proposal_id}/approve")

    again = world["admin"].post(f"{PROPOSALS}/{proposal_id}/approve")
    rejected = world["admin"].post(f"{PROPOSALS}/{proposal_id}/reject", json={"reason": "late"})

    assert (again.status_code, rejected.status_code) == (409, 409)
    assert again.json()["error"]["code"] == "proposal_not_pending"
    assert len([e for e in world.audit() if e.action == "settings.updated"]) == 1


def test_proposing_the_current_settings_is_refused(world: World) -> None:
    current = world["lead"].get(SETTINGS).json()
    same = {k: current[k] for k in ("sla", "business_hours", "timezone", "holidays")}

    response = _propose_settings(world, values=same)

    assert response.status_code == 409 and response.json()["error"]["code"] == "no_change"


@pytest.mark.parametrize(
    "payload",
    [
        {**NEW_SETTINGS, "sla": {"value": 0, "unit": "business_days"}},
        {**NEW_SETTINGS, "timezone": "Mars/Olympus"},
        {"sla": NEW_SETTINGS["sla"]},
        {},
    ],
)
def test_an_invalid_proposal_is_a_400_and_is_not_stored(
    world: World, payload: dict[str, Any]
) -> None:
    response = _propose_settings(world, values=payload)

    assert response.status_code == 400
    assert response.json()["error"]["code"] == "validation_failed"
    assert world["admin"].get(PROPOSALS).json() == []


@pytest.mark.parametrize(
    "body",
    [
        {"entity_type": "settings", "action": "publish", "payload": {}},
        {
            "entity_type": "settings",
            "action": "update",
            "entity_id": str(uuid.uuid4()),
            "payload": NEW_SETTINGS,
        },
        {"entity_type": "request_type", "action": "update", "payload": {}},
        {"entity_type": "request_type", "action": "publish", "payload": {}},
        {"entity_type": "users", "action": "update", "payload": {}},
        {"entity_type": "settings", "action": "update", "payload": NEW_SETTINGS, "extra": 1},
    ],
)
def test_kinds_of_change_that_can_not_be_proposed_are_refused(
    world: World, body: dict[str, Any]
) -> None:
    response = world["lead"].post(PROPOSALS, json=body)

    assert response.status_code == 400
    assert world["admin"].get(PROPOSALS).json() == []


def test_a_proposal_for_an_unknown_request_type_is_404(world: World) -> None:
    assert _propose_type(world, "activate", str(uuid.uuid4())).status_code == 404


def test_approval_is_refused_when_the_settings_changed_after_the_proposal(world: World) -> None:
    proposal_id = _propose_settings(world).json()["id"]
    changed = {**NEW_SETTINGS, "timezone": "America/Chicago"}
    assert world["admin"].put(SETTINGS, json=changed).status_code == 200

    detail = world["admin"].get(f"{PROPOSALS}/{proposal_id}").json()
    response = world["admin"].post(f"{PROPOSALS}/{proposal_id}/approve")

    assert detail["stale"] is True
    assert response.status_code == 409 and response.json()["error"]["code"] == "proposal_stale"
    assert world["admin"].get(SETTINGS).json()["timezone"] == "America/Chicago"
    assert world.proposal(proposal_id).status.value == "pending"  # can still be rejected
    assert (
        world["admin"]
        .post(f"{PROPOSALS}/{proposal_id}/reject", json={"reason": "out of date"})
        .status_code
        == 200
    )


def test_reject_needs_a_reason_and_applies_nothing(world: World) -> None:
    proposal_id = _propose_settings(world).json()["id"]

    for body in ({}, {"reason": ""}, {"reason": "   "}, {"reason": "x" * 501}):
        assert (
            world["admin"].post(f"{PROPOSALS}/{proposal_id}/reject", json=body).status_code == 400
        )
    response = world["admin"].post(f"{PROPOSALS}/{proposal_id}/reject", json={"reason": "Not now"})

    assert response.status_code == 200
    body = response.json()
    assert (body["status"], body["review_note"]) == ("rejected", "Not now")
    assert (
        body["reviewed_by"]["id"] == str(world.users["admin"].id)
        and body["reviewed_at"] is not None
    )
    assert world["admin"].get(SETTINGS).json()["is_default"] is True
    last = world.audit()[-1]
    assert (
        last.action == "proposal.rejected"
        and last.after is not None
        and last.after["reason"] == "Not now"
    )
    assert world["admin"].post(f"{PROPOSALS}/{proposal_id}/approve").status_code == 409


def test_a_team_leader_can_withdraw_only_their_own_pending_proposal(world: World) -> None:
    proposal_id = _propose_settings(world).json()["id"]

    other = world["lead2"].post(f"{PROPOSALS}/{proposal_id}/withdraw")
    admin = world["admin"].post(f"{PROPOSALS}/{proposal_id}/withdraw")
    mine = world["lead"].post(f"{PROPOSALS}/{proposal_id}/withdraw")
    again = world["lead"].post(f"{PROPOSALS}/{proposal_id}/withdraw")

    assert (other.status_code, admin.status_code, mine.status_code, again.status_code) == (
        404,
        403,
        200,
        409,
    )
    assert mine.json()["status"] == "withdrawn"
    assert world["admin"].post(f"{PROPOSALS}/{proposal_id}/approve").status_code == 409
    assert world.audit()[-1].action == "proposal.withdrawn"


def test_team_leaders_see_only_their_own_proposals_but_the_admin_sees_all(world: World) -> None:
    mine = _propose_settings(world, "lead").json()["id"]
    theirs = _propose_settings(
        world, "lead2", {**NEW_SETTINGS, "timezone": "America/Chicago"}
    ).json()["id"]

    lead_ids = [p["id"] for p in world["lead"].get(PROPOSALS).json()]
    admin_ids = [p["id"] for p in world["admin"].get(PROPOSALS).json()]

    assert lead_ids == [mine] and sorted(admin_ids) == sorted([mine, theirs])
    assert world["lead"].get(f"{PROPOSALS}/{theirs}").status_code == 404
    assert world["lead"].get(f"{PROPOSALS}/{mine}").status_code == 200
    assert world["admin"].get(f"{PROPOSALS}/{theirs}").status_code == 200


def test_the_list_can_be_filtered_by_status_and_shows_names_and_times(world: World) -> None:
    first = _propose_settings(world).json()["id"]
    _propose_settings(world, "lead2", {**NEW_SETTINGS, "timezone": "America/Chicago"})
    world["admin"].post(f"{PROPOSALS}/{first}/reject", json={"reason": "no"})

    pending = world["admin"].get(f"{PROPOSALS}?status=pending").json()
    rejected = world["admin"].get(f"{PROPOSALS}?status=rejected").json()

    assert [p["status"] for p in pending] == ["pending"] and [p["id"] for p in rejected] == [first]
    assert (
        rejected[0]["proposed_by"]["name"] == "Test User"
        and rejected[0]["reviewed_by"]["name"] == "Test User"
    )
    assert rejected[0]["proposed_at"].endswith("Z") or "+" in rejected[0]["proposed_at"]
    assert world["admin"].get(f"{PROPOSALS}?status=bogus").status_code == 400


def test_the_detail_shows_what_is_proposed_and_what_is_live(world: World) -> None:
    proposal_id = _propose_settings(world).json()["id"]

    detail = world["admin"].get(f"{PROPOSALS}/{proposal_id}").json()

    assert detail["proposed"]["sla"] == NEW_SETTINGS["sla"]
    assert detail["current"]["sla"] == {"value": 1, "unit": "business_days"}
    assert detail["stale"] is False


# --- request-type proposals ---------------------------------------------------------------------


def test_a_proposal_to_create_a_type_creates_it_only_on_approval(world: World) -> None:
    response = world["lead"].post(
        PROPOSALS,
        json={
            "entity_type": "request_type",
            "action": "create",
            "payload": {"key": "phone_change", "name": "Phone change"},
        },
    )
    assert response.status_code == 201
    proposal_id = response.json()["id"]
    assert world["admin"].get(TYPES).json() == []

    approved = world["admin"].post(f"{PROPOSALS}/{proposal_id}/approve")

    assert approved.status_code == 200
    types = world["admin"].get(TYPES).json()
    assert [t["key"] for t in types] == ["phone_change"] and types[0]["is_active"] is False
    assert approved.json()["entity_id"] == types[0]["id"]


def test_a_taken_key_is_refused_when_proposing_and_when_approving(world: World) -> None:
    body = {
        "entity_type": "request_type",
        "action": "create",
        "payload": {"key": "phone_change", "name": "Phone change"},
    }
    first = world["lead"].post(PROPOSALS, json=body).json()["id"]
    second = world["lead2"].post(PROPOSALS, json=body).json()["id"]
    world["admin"].post(f"{PROPOSALS}/{first}/approve")

    again = world["admin"].post(f"{PROPOSALS}/{second}/approve")
    late = world["lead"].post(PROPOSALS, json=body)

    assert again.status_code == 409 and again.json()["error"]["code"] == "key_in_use"
    assert late.status_code == 409
    assert world.proposal(second).status.value == "pending"  # nothing was half-applied
    assert len(world["admin"].get(TYPES).json()) == 1


def test_a_draft_proposal_is_saved_as_the_draft_only_on_approval(world: World) -> None:
    type_id = _new_type(world)
    created = _propose_type(world, "save_draft", type_id, {"definition": GOOD_DEFINITION})
    assert created.status_code == 201
    assert world["admin"].get(f"{TYPES}/{type_id}").json()["draft"] == {"fields": [], "actions": []}

    world["admin"].post(f"{PROPOSALS}/{created.json()['id']}/approve")

    draft = world["admin"].get(f"{TYPES}/{type_id}").json()["draft"]
    assert draft["fields"][0]["key"] == "street"
    assert draft["actions"][0] == {"kind": "update_field", "from": "street", "zoho_field": "Street"}
    assert "request_type.draft_saved" in [e.action for e in world.audit()]


def test_a_badly_shaped_draft_proposal_is_refused(world: World) -> None:
    type_id = _new_type(world)

    response = _propose_type(
        world,
        "save_draft",
        type_id,
        {"definition": {"fields": [_field("a"), _field("a")], "actions": []}},
    )

    assert response.status_code == 400 and response.json()["error"]["code"] == "validation_failed"


def test_publishing_is_checked_against_zoho_when_proposed_and_again_when_approved(
    world: World, zoho: respx.MockRouter
) -> None:
    type_id = _new_type(world)
    world["admin"].put(f"{TYPES}/{type_id}/draft", json={"definition": GOOD_DEFINITION})
    created = _propose_type(world, "publish", type_id)
    assert created.status_code == 201
    proposal_id = created.json()["id"]
    assert world["admin"].get(f"{TYPES}/{type_id}").json()["current_version"] is None

    approved = world["admin"].post(f"{PROPOSALS}/{proposal_id}/approve")

    assert approved.status_code == 200
    detail = world["admin"].get(f"{TYPES}/{type_id}").json()
    assert detail["current_version"] == 1 and detail["has_draft"] is False
    assert zoho.calls.call_count == 2  # once for the proposer, once for the approver
    assert [e.action for e in world.audit()][-2:] == ["request_type.published", "proposal.approved"]


def test_a_publish_proposal_with_zoho_problems_is_refused(
    world: World, zoho: respx.MockRouter
) -> None:
    type_id = _new_type(world)
    bad = {
        "fields": [_field("x")],
        "actions": [{"kind": "update_field", "from": "x", "zoho_field": "Nope"}],
    }
    world["admin"].put(f"{TYPES}/{type_id}/draft", json={"definition": bad})

    response = _propose_type(world, "publish", type_id)

    assert response.status_code == 400
    assert response.json()["error"]["details"]["problems"][0]["code"] == "unknown_zoho_field"
    assert world["admin"].get(PROPOSALS).json() == []


def test_approval_fails_cleanly_when_zoho_changed_since_the_proposal(world: World) -> None:
    type_id = _new_type(world)
    world["admin"].put(f"{TYPES}/{type_id}/draft", json={"definition": GOOD_DEFINITION})
    url = f"{get_settings().zoho_api_url}/crm/v6/settings/fields"
    with respx.mock() as router:
        router.get(url).mock(return_value=Response(200, json={"fields": ZOHO_FIELDS}))
        proposal_id = _propose_type(world, "publish", type_id).json()["id"]
    read_only = [_zoho_field("Street", read_only=True), _zoho_field("City")]
    with respx.mock() as router:
        router.get(url).mock(return_value=Response(200, json={"fields": read_only}))
        response = world["admin"].post(f"{PROPOSALS}/{proposal_id}/approve")

    assert (
        response.status_code == 400
        and response.json()["error"]["code"] == "publish_validation_failed"
    )
    assert world.proposal(proposal_id).status.value == "pending"
    with world.factory() as session:
        assert session.scalars(select(RequestTypeVersion)).all() == []
    assert "proposal.approved" not in [e.action for e in world.audit()]


def test_without_a_zoho_token_a_publish_proposal_is_refused_and_nothing_is_stored(
    session_factory: sessionmaker[Session], make_user: MakeUser, world: World
) -> None:
    type_id = _new_type(world)
    world["admin"].put(f"{TYPES}/{type_id}/draft", json={"definition": GOOD_DEFINITION})
    client, who = client_for(session_factory)  # the real, unavailable token provider
    who.user_id = world.users["lead"].id

    response = client.post(
        PROPOSALS,
        json={
            "entity_type": "request_type",
            "action": "publish",
            "entity_id": type_id,
            "payload": {},
        },
    )

    assert response.status_code == 503 and response.json()["error"]["code"] == "zoho_not_connected"
    assert world["admin"].get(PROPOSALS).json() == []


def test_publish_needs_saved_draft_changes(world: World, zoho: respx.MockRouter) -> None:
    type_id = _new_type(world)
    world["admin"].put(f"{TYPES}/{type_id}/draft", json={"definition": GOOD_DEFINITION})
    world["admin"].post(f"{TYPES}/{type_id}/publish")

    response = _propose_type(world, "publish", type_id)

    assert response.status_code == 409 and response.json()["error"]["code"] == "no_draft"


def test_turning_a_type_on_or_off_by_proposal(world: World, zoho: respx.MockRouter) -> None:
    type_id = _new_type(world)
    assert _propose_type(world, "activate", type_id).json()["error"]["code"] == "not_published"
    world["admin"].put(f"{TYPES}/{type_id}/draft", json={"definition": GOOD_DEFINITION})
    world["admin"].post(f"{TYPES}/{type_id}/publish")
    on = _propose_type(world, "activate", type_id)
    assert on.status_code == 201 and on.json()["summary"] == "Turn on Name change"
    assert _propose_type(world, "deactivate", type_id).json()["error"]["code"] == "no_change"

    world["admin"].post(f"{PROPOSALS}/{on.json()['id']}/approve")

    assert world["admin"].get(f"{TYPES}/{type_id}").json()["is_active"] is True
    assert _propose_type(world, "activate", type_id).json()["error"]["code"] == "no_change"
    off = _propose_type(world, "deactivate", type_id)
    world["admin"].post(f"{PROPOSALS}/{off.json()['id']}/approve")
    assert world["admin"].get(f"{TYPES}/{type_id}").json()["is_active"] is False


def test_approving_a_type_proposal_is_refused_when_the_type_changed_meanwhile(world: World) -> None:
    type_id = _new_type(world)
    proposal_id = _propose_type(
        world, "save_draft", type_id, {"definition": GOOD_DEFINITION}
    ).json()["id"]
    world["admin"].put(
        f"{TYPES}/{type_id}/draft", json={"name": "Renamed", "definition": GOOD_DEFINITION}
    )

    response = world["admin"].post(f"{PROPOSALS}/{proposal_id}/approve")

    assert response.status_code == 409 and response.json()["error"]["code"] == "proposal_stale"
    assert world["admin"].get(f"{TYPES}/{type_id}").json()["name"] == "Renamed"


def test_an_unknown_proposal_is_404_everywhere(world: World) -> None:
    missing = uuid.uuid4()

    assert world["admin"].get(f"{PROPOSALS}/{missing}").status_code == 404
    assert world["admin"].post(f"{PROPOSALS}/{missing}/approve").status_code == 404
    assert (
        world["admin"].post(f"{PROPOSALS}/{missing}/reject", json={"reason": "x"}).status_code
        == 404
    )
    assert world["lead"].post(f"{PROPOSALS}/{missing}/withdraw").status_code == 404


def test_an_unreachable_zoho_stops_a_publish_approval_without_changing_anything(
    world: World,
) -> None:
    type_id = _new_type(world)
    world["admin"].put(f"{TYPES}/{type_id}/draft", json={"definition": GOOD_DEFINITION})
    url = f"{get_settings().zoho_api_url}/crm/v6/settings/fields"
    with respx.mock() as router:
        router.get(url).mock(return_value=Response(200, json={"fields": ZOHO_FIELDS}))
        proposal_id = _propose_type(world, "publish", type_id).json()["id"]
    with respx.mock() as router:
        router.get(url).mock(side_effect=httpx.ConnectError("down"))
        response = world["admin"].post(f"{PROPOSALS}/{proposal_id}/approve")

    assert response.status_code == 502 and response.json()["error"]["code"] == "zoho_unavailable"
    assert world.proposal(proposal_id).status.value == "pending"


# --- review fixes: duplicates and unrelated edits -----------------------------------------------


def test_the_same_pending_change_cannot_be_sent_twice_by_one_person(world: World) -> None:
    first = _propose_settings(world)
    again = _propose_settings(world)
    other_person = _propose_settings(world, "lead2")

    assert (first.status_code, again.status_code, other_person.status_code) == (201, 409, 201)
    assert again.json()["error"]["code"] == "duplicate_proposal"
    world["lead"].post(f"{PROPOSALS}/{first.json()['id']}/withdraw")
    assert _propose_settings(world).status_code == 201  # fine again once the first is withdrawn


def test_turning_a_type_on_stays_valid_when_only_its_draft_changes(
    world: World, zoho: respx.MockRouter
) -> None:
    type_id = _new_type(world)
    world["admin"].put(f"{TYPES}/{type_id}/draft", json={"definition": GOOD_DEFINITION})
    world["admin"].post(f"{TYPES}/{type_id}/publish")
    proposal_id = _propose_type(world, "activate", type_id).json()["id"]
    world["admin"].put(
        f"{TYPES}/{type_id}/draft", json={"name": "Renamed", "definition": GOOD_DEFINITION}
    )

    detail = world["admin"].get(f"{PROPOSALS}/{proposal_id}").json()
    approved = world["admin"].post(f"{PROPOSALS}/{proposal_id}/approve")

    assert detail["stale"] is False
    assert approved.status_code == 200
    assert world["admin"].get(f"{TYPES}/{type_id}").json()["is_active"] is True


def test_turning_a_type_on_is_stale_when_its_published_state_changes(
    world: World, zoho: respx.MockRouter
) -> None:
    type_id = _new_type(world)
    world["admin"].put(f"{TYPES}/{type_id}/draft", json={"definition": GOOD_DEFINITION})
    world["admin"].post(f"{TYPES}/{type_id}/publish")
    proposal_id = _propose_type(world, "activate", type_id).json()["id"]
    world["admin"].post(f"{TYPES}/{type_id}/activate")  # someone turned it on directly

    response = world["admin"].post(f"{PROPOSALS}/{proposal_id}/approve")

    assert response.status_code == 409 and response.json()["error"]["code"] == "proposal_stale"
