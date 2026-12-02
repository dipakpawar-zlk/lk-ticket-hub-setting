"""Settings -> Users: listing, filtering, approval, role changes, enable/disable and their rules."""

from collections.abc import Callable
from typing import Any

import pytest
from sqlalchemy import select
from sqlalchemy.orm import Session, sessionmaker

from app.models import AuditLog, Role, User, UserStatus
from tests.settings_app import client_for

MakeUser = Callable[..., User]
USERS = "/api/v1/admin/users"


def _audit(factory: sessionmaker[Session]) -> list[AuditLog]:
    with factory() as session:
        return list(session.scalars(select(AuditLog).order_by(AuditLog.id)))


def _get(factory: sessionmaker[Session], user_id: Any) -> User:
    with factory() as session:
        user = session.get(User, user_id)
        assert user is not None
        return user


# --- access -------------------------------------------------------------------------------


@pytest.mark.parametrize(
    ("role", "allowed"), [(Role.ADMIN, True), (Role.TEAM_LEAD, False), (Role.AGENT, False)]
)
def test_only_admins_can_list_and_change_users(
    session_factory: sessionmaker[Session], make_user: MakeUser, role: Role, allowed: bool
) -> None:
    client, who = client_for(session_factory)
    who.user_id = make_user(role).id
    other = make_user(Role.AGENT)

    listing = client.get(USERS)
    change = client.patch(f"{USERS}/{other.id}", json={"status": "deactivated"})

    assert (listing.status_code, change.status_code) == ((200, 200) if allowed else (403, 403))
    if not allowed:
        assert listing.json()["error"]["code"] == "permission_denied"
        assert _get(session_factory, other.id).status is UserStatus.ACTIVE


def test_writes_need_the_csrf_header(
    session_factory: sessionmaker[Session], make_user: MakeUser
) -> None:
    client, who = client_for(session_factory)
    who.user_id = make_user(Role.ADMIN).id
    other = make_user(Role.AGENT)

    response = client.patch(
        f"{USERS}/{other.id}", json={"status": "deactivated"}, headers={"X-Requested-With": ""}
    )

    assert response.status_code == 403
    assert response.json()["error"]["code"] == "csrf_header_missing"
    assert _get(session_factory, other.id).status is UserStatus.ACTIVE


# --- listing and filtering ----------------------------------------------------------------


def test_list_puts_pending_first_marks_me_and_pages(
    session_factory: sessionmaker[Session], make_user: MakeUser
) -> None:
    client, who = client_for(session_factory)
    admin = make_user(Role.ADMIN, email="zed@example.test")
    make_user(Role.AGENT, email="amy@example.test")
    make_user(None, UserStatus.PENDING, email="new@example.test")
    who.user_id = admin.id

    body = client.get(USERS).json()

    assert body["total"] == 3 and body["page"] == 1 and body["page_size"] == 25
    assert [u["email"] for u in body["items"]] == [
        "new@example.test",
        "amy@example.test",
        "zed@example.test",
    ]
    assert [u["is_me"] for u in body["items"]] == [False, False, True]
    assert (
        client.get(f"{USERS}?page_size=2&page=2").json()["items"][0]["email"] == "zed@example.test"
    )


@pytest.mark.parametrize(
    ("query", "expected"),
    [
        ("q=AMY", ["amy@example.test"]),
        ("q=team_lead", ["lee@example.test"]),
        ("q=deactiv", ["old@example.test"]),
        ("status=pending", ["new@example.test"]),
        ("role=agent", ["amy@example.test", "old@example.test"]),
        ("q=100%25", []),  # a literal % must not match everything
    ],
)
def test_filtering(
    session_factory: sessionmaker[Session], make_user: MakeUser, query: str, expected: list[str]
) -> None:
    client, who = client_for(session_factory)
    who.user_id = make_user(Role.ADMIN, email="root@example.test").id
    make_user(Role.AGENT, email="amy@example.test")
    make_user(Role.TEAM_LEAD, email="lee@example.test")
    make_user(Role.AGENT, UserStatus.DEACTIVATED, email="old@example.test")
    make_user(None, UserStatus.PENDING, email="new@example.test")

    emails = [u["email"] for u in client.get(f"{USERS}?{query}").json()["items"]]

    assert sorted(emails) == sorted(expected)


# --- approval -----------------------------------------------------------------------------


@pytest.mark.parametrize("role", list(Role))
def test_approving_a_pending_user_sets_role_and_status_and_audits(
    session_factory: sessionmaker[Session], make_user: MakeUser, role: Role
) -> None:
    client, who = client_for(session_factory)
    admin = make_user(Role.ADMIN)
    pending = make_user(None, UserStatus.PENDING)
    who.user_id = admin.id

    response = client.patch(
        f"{USERS}/{pending.id}",
        json={"role": role.value, "status": "active"},
        headers={"X-Request-ID": "r1"},
    )

    assert response.status_code == 200
    assert response.json()["role"] == role.value and response.json()["status"] == "active"
    saved = _get(session_factory, pending.id)
    assert (saved.role, saved.status, saved.approved_by) == (role, UserStatus.ACTIVE, admin.id)
    (entry,) = _audit(session_factory)
    assert (entry.action, entry.actor_user_id, entry.entity_id) == (
        "user.approved",
        admin.id,
        str(pending.id),
    )
    assert entry.before == {"role": None, "status": "pending"}
    assert entry.after == {"role": role.value, "status": "active"}
    assert entry.correlation_id == "r1"
    assert pending.email not in str(entry.before) + str(
        entry.after
    )  # no personal data in the audit values


@pytest.mark.parametrize(
    "body", [{"status": "active"}, {"role": "agent"}, {"role": "agent", "status": "deactivated"}]
)
def test_approval_needs_both_a_role_and_active(
    session_factory: sessionmaker[Session], make_user: MakeUser, body: dict[str, str]
) -> None:
    client, who = client_for(session_factory)
    who.user_id = make_user(Role.ADMIN).id
    pending = make_user(None, UserStatus.PENDING)

    response = client.patch(f"{USERS}/{pending.id}", json=body)

    assert response.status_code == 400
    assert response.json()["error"]["code"] == "approval_requires_role"
    assert _get(session_factory, pending.id).status is UserStatus.PENDING
    assert _audit(session_factory) == []


# --- role changes -------------------------------------------------------------------------


def test_changing_a_role_takes_effect_on_the_users_next_request(
    session_factory: sessionmaker[Session], make_user: MakeUser
) -> None:
    client, who = client_for(session_factory)
    admin, other_admin = make_user(Role.ADMIN), make_user(Role.ADMIN)
    who.user_id = admin.id

    assert client.patch(f"{USERS}/{other_admin.id}", json={"role": "agent"}).status_code == 200
    assert _audit(session_factory)[0].action == "user.role_changed"

    who.user_id = other_admin.id  # the demoted admin, same URL as before
    response = client.get(USERS)
    assert response.status_code == 403
    assert response.json()["error"]["code"] == "permission_denied"


@pytest.mark.parametrize("new_role", ["admin", "team_lead", "agent"])
def test_all_three_roles_can_be_assigned(
    session_factory: sessionmaker[Session], make_user: MakeUser, new_role: str
) -> None:
    client, who = client_for(session_factory)
    who.user_id = make_user(Role.ADMIN).id
    target = make_user(Role.AGENT if new_role != "agent" else Role.TEAM_LEAD)

    assert client.patch(f"{USERS}/{target.id}", json={"role": new_role}).status_code == 200
    assert _get(session_factory, target.id).role is Role(new_role)


def test_an_unknown_role_is_a_400_and_nothing_changes(
    session_factory: sessionmaker[Session], make_user: MakeUser
) -> None:
    client, who = client_for(session_factory)
    who.user_id = make_user(Role.ADMIN).id
    target = make_user(Role.AGENT)

    response = client.patch(f"{USERS}/{target.id}", json={"role": "superuser"})

    assert response.status_code == 400
    assert _get(session_factory, target.id).role is Role.AGENT


@pytest.mark.parametrize(
    "body", [{}, {"role": None, "status": None}, {"status": "pending"}, {"extra": 1}]
)
def test_bad_update_bodies_are_400(
    session_factory: sessionmaker[Session], make_user: MakeUser, body: dict[str, Any]
) -> None:
    client, who = client_for(session_factory)
    who.user_id = make_user(Role.ADMIN).id
    target = make_user(Role.AGENT)

    assert client.patch(f"{USERS}/{target.id}", json=body).status_code == 400


def test_cannot_change_the_role_of_a_disabled_user(
    session_factory: sessionmaker[Session], make_user: MakeUser
) -> None:
    client, who = client_for(session_factory)
    who.user_id = make_user(Role.ADMIN).id
    target = make_user(Role.AGENT, UserStatus.DEACTIVATED)

    response = client.patch(f"{USERS}/{target.id}", json={"role": "team_lead"})

    assert response.status_code == 409
    assert response.json()["error"]["code"] == "user_not_active"


# --- enable and disable -------------------------------------------------------------------


def test_disable_then_enable_and_the_disabled_user_is_locked_out(
    session_factory: sessionmaker[Session], make_user: MakeUser
) -> None:
    client, who = client_for(session_factory)
    admin, lead = make_user(Role.ADMIN), make_user(Role.TEAM_LEAD)
    who.user_id = admin.id

    assert client.patch(f"{USERS}/{lead.id}", json={"status": "deactivated"}).status_code == 200
    assert _get(session_factory, lead.id).status is UserStatus.DEACTIVATED
    who.user_id = lead.id
    assert client.get("/api/v1/admin/roles").json()["error"]["code"] == "account_not_active"

    who.user_id = admin.id
    assert client.patch(f"{USERS}/{lead.id}", json={"status": "active"}).status_code == 200
    who.user_id = lead.id
    assert client.get("/api/v1/admin/roles").status_code == 200
    assert [e.action for e in _audit(session_factory)] == ["user.deactivated", "user.reactivated"]


def test_repeating_the_same_change_is_harmless_and_not_audited_twice(
    session_factory: sessionmaker[Session], make_user: MakeUser
) -> None:
    client, who = client_for(session_factory)
    who.user_id = make_user(Role.ADMIN).id
    target = make_user(Role.AGENT)

    client.patch(f"{USERS}/{target.id}", json={"status": "deactivated"})
    assert client.patch(f"{USERS}/{target.id}", json={"status": "deactivated"}).status_code == 200

    assert len(_audit(session_factory)) == 1


# --- protection rules ---------------------------------------------------------------------


@pytest.mark.parametrize("body", [{"role": "agent"}, {"status": "deactivated"}, {"role": "admin"}])
def test_users_cannot_change_their_own_role_or_status(
    session_factory: sessionmaker[Session], make_user: MakeUser, body: dict[str, str]
) -> None:
    client, who = client_for(session_factory)
    admin = make_user(Role.ADMIN)
    make_user(Role.ADMIN)  # a second admin, so this is not the last-admin rule
    who.user_id = admin.id

    response = client.patch(f"{USERS}/{admin.id}", json=body)

    assert response.status_code == 403
    assert response.json()["error"]["code"] == "cannot_change_self"
    assert _get(session_factory, admin.id).role is Role.ADMIN
    assert _audit(session_factory) == []


def test_the_last_active_admin_cannot_be_demoted_or_disabled(
    session_factory: sessionmaker[Session], make_user: MakeUser
) -> None:
    """The acting admin is the only active admin here, but is not the target: a disabled admin
    and a team lead exist. Directly exercise the rule through the service."""
    from app.errors import AppError
    from app.services.users import update_user

    admin = make_user(Role.ADMIN)
    actor = make_user(Role.TEAM_LEAD)  # not an admin, so it is the only active admin being targeted

    with session_factory() as session:
        actor_row = session.get(User, actor.id)
        assert actor_row is not None
        for kwargs in (
            {"new_role": Role.AGENT, "new_status": None},
            {"new_role": None, "new_status": UserStatus.DEACTIVATED},
        ):
            with pytest.raises(AppError) as refused:
                update_user(session, actor=actor_row, user_id=admin.id, **kwargs)
            assert refused.value.code == "last_admin"
            session.rollback()
    assert _get(session_factory, admin.id).role is Role.ADMIN
    assert _get(session_factory, admin.id).status is UserStatus.ACTIVE


def test_an_admin_can_be_demoted_when_another_active_admin_remains(
    session_factory: sessionmaker[Session], make_user: MakeUser
) -> None:
    client, who = client_for(session_factory)
    first, second = make_user(Role.ADMIN), make_user(Role.ADMIN)
    who.user_id = first.id

    assert client.patch(f"{USERS}/{second.id}", json={"role": "team_lead"}).status_code == 200


def test_a_disabled_admin_does_not_count_as_an_active_admin(
    session_factory: sessionmaker[Session], make_user: MakeUser
) -> None:
    from app.errors import AppError
    from app.services.users import update_user

    only_active = make_user(Role.ADMIN)
    make_user(Role.ADMIN, UserStatus.DEACTIVATED)
    actor = make_user(Role.TEAM_LEAD)

    with session_factory() as session:
        actor_row = session.get(User, actor.id)
        assert actor_row is not None
        with pytest.raises(AppError) as refused:
            update_user(
                session,
                actor=actor_row,
                user_id=only_active.id,
                new_role=Role.AGENT,
                new_status=None,
            )
    assert refused.value.code == "last_admin"


def test_unknown_user_is_404(session_factory: sessionmaker[Session], make_user: MakeUser) -> None:
    import uuid

    client, who = client_for(session_factory)
    who.user_id = make_user(Role.ADMIN).id

    response = client.patch(f"{USERS}/{uuid.uuid4()}", json={"role": "agent"})

    assert response.status_code == 404
    assert response.json()["error"]["code"] == "not_found"


def test_one_request_can_enable_a_disabled_user_and_change_their_role(
    session_factory: sessionmaker[Session], make_user: MakeUser
) -> None:
    client, who = client_for(session_factory)
    who.user_id = make_user(Role.ADMIN).id
    target = make_user(Role.AGENT, UserStatus.DEACTIVATED)

    response = client.patch(f"{USERS}/{target.id}", json={"role": "team_lead", "status": "active"})

    assert response.status_code == 200
    saved = _get(session_factory, target.id)
    assert (saved.role, saved.status) == (Role.TEAM_LEAD, UserStatus.ACTIVE)
