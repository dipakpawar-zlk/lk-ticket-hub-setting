"""Settings -> SLA & hours: loading, saving, validation, permissions and audit."""

from collections.abc import Callable
from typing import Any

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import select
from sqlalchemy.orm import Session, sessionmaker

from app.models import AuditLog, Role, User
from tests.settings_app import client_for

MakeUser = Callable[..., User]
URL = "/api/v1/admin/settings"

VALID: dict[str, Any] = {
    "sla": {"value": 2, "unit": "business_days"},
    "business_hours": {"days": ["mon", "tue", "wed", "thu"], "start": "08:30", "end": "17:00"},
    "timezone": "Asia/Manila",
    "holidays": ["2027-01-01", "2026-12-25"],
}


def _audit(factory: sessionmaker[Session]) -> list[AuditLog]:
    with factory() as session:
        return list(session.scalars(select(AuditLog).order_by(AuditLog.id)))


def _as(factory: sessionmaker[Session], make_user: MakeUser, role: Role = Role.ADMIN) -> TestClient:
    client, who = client_for(factory)
    who.user_id = make_user(role).id
    return client


def _with(**changes: Any) -> dict[str, Any]:
    return {**VALID, **changes}


@pytest.mark.parametrize(
    ("role", "status"), [(Role.ADMIN, 200), (Role.TEAM_LEAD, 200), (Role.AGENT, 403)]
)
def test_reading_needs_settings_view(
    session_factory: sessionmaker[Session], make_user: MakeUser, role: Role, status: int
) -> None:
    assert _as(session_factory, make_user, role).get(URL).status_code == status


@pytest.mark.parametrize(
    ("role", "status"), [(Role.ADMIN, 200), (Role.TEAM_LEAD, 403), (Role.AGENT, 403)]
)
def test_saving_needs_sla_manage(
    session_factory: sessionmaker[Session], make_user: MakeUser, role: Role, status: int
) -> None:
    client = _as(session_factory, make_user, role)

    response = client.put(URL, json=VALID)

    assert response.status_code == status
    if status == 403:
        assert response.json()["error"]["code"] == "permission_denied"
        assert _audit(session_factory) == []


def test_defaults_are_returned_before_anything_is_saved(
    session_factory: sessionmaker[Session], make_user: MakeUser
) -> None:
    body = _as(session_factory, make_user).get(URL).json()

    assert body["is_default"] is True and body["updated_at"] is None
    assert body["sla"] == {"value": 1, "unit": "business_days"}
    assert body["business_hours"] == {
        "days": ["mon", "tue", "wed", "thu", "fri"],
        "start": "09:00",
        "end": "18:00",
    }
    assert body["holidays"] == []
    assert "Asia/Manila" in body["time_zones"] and body["timezone"] in body["time_zones"]


def test_save_then_load_round_trips_sorts_holidays_and_audits(
    session_factory: sessionmaker[Session], make_user: MakeUser
) -> None:
    client, who = client_for(session_factory)
    admin = make_user(Role.ADMIN)
    who.user_id = admin.id

    saved = client.put(URL, json=VALID, headers={"X-Request-ID": "s1"})
    loaded = client.get(URL).json()

    assert saved.status_code == 200
    assert loaded["is_default"] is False and loaded["updated_at"] is not None
    assert loaded["sla"] == VALID["sla"] and loaded["timezone"] == "Asia/Manila"
    assert loaded["business_hours"] == VALID["business_hours"]
    assert loaded["holidays"] == ["2026-12-25", "2027-01-01"]
    (entry,) = _audit(session_factory)
    assert (entry.action, entry.actor_user_id, entry.correlation_id) == (
        "settings.updated",
        admin.id,
        "s1",
    )
    assert entry.before is not None and entry.after is not None
    assert entry.before["sla"] == {"value": 1, "unit": "business_days"}
    assert entry.after["sla"] == {"value": 2, "unit": "business_days"}


def test_saving_the_same_values_again_adds_no_audit_row_and_keeps_the_version(
    session_factory: sessionmaker[Session], make_user: MakeUser
) -> None:
    client = _as(session_factory, make_user)
    first = client.put(URL, json=VALID).json()

    second = client.put(URL, json=VALID).json()

    assert second["version"] == first["version"]
    assert len(_audit(session_factory)) == 1


def test_the_version_changes_when_a_value_changes(
    session_factory: sessionmaker[Session], make_user: MakeUser
) -> None:
    client = _as(session_factory, make_user)
    first = client.put(URL, json=VALID).json()

    second = client.put(URL, json=_with(timezone="America/Chicago")).json()

    assert second["version"] != first["version"]


MANY_HOLIDAYS = [f"2027-{m:02d}-{d:02d}" for m in range(1, 13) for d in range(1, 10)]
HOURS = {"days": ["mon"], "start": "09:00", "end": "18:00"}


@pytest.mark.parametrize(
    ("payload", "field"),
    [
        (_with(sla={"value": 0, "unit": "business_days"}), "sla.value"),
        (_with(sla={"value": 61, "unit": "business_days"}), "sla"),
        (_with(sla={"value": 721, "unit": "business_hours"}), "sla"),
        (_with(sla={"value": 1, "unit": "weeks"}), "sla.unit"),
        (_with(sla={"value": "x", "unit": "business_days"}), "sla.value"),
        (_with(business_hours={**HOURS, "days": []}), "business_hours.days"),
        (_with(business_hours={**HOURS, "days": ["mon", "mon"]}), "business_hours"),
        (_with(business_hours={**HOURS, "days": ["funday"]}), "business_hours.days"),
        (_with(business_hours={**HOURS, "start": "18:00", "end": "09:00"}), "business_hours"),
        (_with(business_hours={**HOURS, "start": "09:00", "end": "09:00"}), "business_hours"),
        (_with(business_hours={**HOURS, "start": "9am"}), "business_hours.start"),
        (_with(business_hours={**HOURS, "end": "24:00"}), "business_hours.end"),
        (_with(timezone="Mars/Olympus"), "body"),
        (_with(timezone=""), "body"),
        (_with(holidays=["2026-12-25", "2026-12-25"]), "body"),
        (_with(holidays=["not-a-date"]), "holidays"),
        (_with(holidays=MANY_HOLIDAYS), "holidays"),
        ({**VALID, "extra": 1}, "extra"),
        ({k: v for k, v in VALID.items() if k != "sla"}, "sla"),
    ],
)
def test_invalid_settings_are_a_400_and_nothing_is_saved(
    session_factory: sessionmaker[Session],
    make_user: MakeUser,
    payload: dict[str, Any],
    field: str,
) -> None:
    client = _as(session_factory, make_user)

    response = client.put(URL, json=payload)

    assert response.status_code == 400
    error = response.json()["error"]
    assert error["code"] == "validation_failed"
    assert any(
        f["field"].startswith(f"body.{field}") or field == "body"
        for f in error["details"]["fields"]
    )
    assert client.get(URL).json()["is_default"] is True
    assert _audit(session_factory) == []


def test_writes_need_the_csrf_header(
    session_factory: sessionmaker[Session], make_user: MakeUser
) -> None:
    client = _as(session_factory, make_user)

    response = client.put(URL, json=VALID, headers={"X-Requested-With": ""})

    assert response.status_code == 403
    assert response.json()["error"]["code"] == "csrf_header_missing"


def test_demoted_admin_cannot_save_on_the_next_request(
    session_factory: sessionmaker[Session], make_user: MakeUser
) -> None:
    client, who = client_for(session_factory)
    admin = make_user(Role.ADMIN)
    who.user_id = admin.id
    assert client.put(URL, json=VALID).status_code == 200
    with session_factory() as session:
        row = session.get(User, admin.id)
        assert row is not None
        row.role = Role.TEAM_LEAD
        session.commit()

    assert client.put(URL, json=_with(timezone="America/Chicago")).status_code == 403
    assert client.get(URL).json()["timezone"] == "Asia/Manila"


def test_two_first_saves_at_the_same_moment_do_not_fail(
    session_factory: sessionmaker[Session], make_user: MakeUser, monkeypatch: pytest.MonkeyPatch
) -> None:
    """The second save finds the rows the first one just added, and updates them."""
    from app.services import sla_settings

    client = _as(session_factory, make_user)
    assert client.put(URL, json=VALID).status_code == 200  # the "other" save: rows now exist
    real = sla_settings._existing_rows
    monkeypatch.setattr(sla_settings, "_existing_rows", lambda session: {})  # ours saw none yet

    response = client.put(URL, json=_with(timezone="America/Chicago"))
    monkeypatch.setattr(sla_settings, "_existing_rows", real)

    assert response.status_code == 200
    assert client.get(URL).json()["timezone"] == "America/Chicago"
