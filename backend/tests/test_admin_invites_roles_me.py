"""Settings -> Invites, Roles & permissions, and /me."""

from collections.abc import Callable
from datetime import UTC, datetime, timedelta

import pytest
from sqlalchemy import select, update
from sqlalchemy.orm import Session, sessionmaker

from app.models import AuditLog, Invite, Role, User, UserStatus
from app.security.permissions import ROLE_PERMISSIONS, Permission
from tests.settings_app import client_for

MakeUser = Callable[..., User]
INVITES = "/api/v1/admin/invites"


# --- invites ------------------------------------------------------------------------------


@pytest.mark.parametrize("role", [Role.TEAM_LEAD, Role.AGENT])
def test_only_admins_can_use_invites(
    session_factory: sessionmaker[Session], make_user: MakeUser, role: Role
) -> None:
    client, who = client_for(session_factory)
    who.user_id = make_user(role).id

    assert client.get(INVITES).status_code == 403
    assert client.post(INVITES, json={"email": "a@b.co", "role": "agent"}).status_code == 403


def test_create_invite_lowercases_sets_seven_days_audits_and_lists(
    session_factory: sessionmaker[Session], make_user: MakeUser
) -> None:
    client, who = client_for(session_factory)
    admin = make_user(Role.ADMIN)
    who.user_id = admin.id

    response = client.post(INVITES, json={"email": " Ana.R@ZLK.com ", "role": "team_lead"})

    assert response.status_code == 201
    body = response.json()
    assert (body["email"], body["role"], body["status"]) == (
        "ana.r@zlk.com",
        "team_lead",
        "pending",
    )
    created = datetime.fromisoformat(body["created_at"])
    expires = datetime.fromisoformat(body["expires_at"])
    assert expires - created == timedelta(days=7) and expires.tzinfo is not None
    with session_factory() as session:
        (entry,) = session.scalars(select(AuditLog)).all()
        assert (entry.action, entry.actor_user_id) == ("invite.created", admin.id)
        assert "ana.r" not in str(entry.after)
    listed = client.get(INVITES).json()
    assert listed["total"] == 1 and listed["items"][0]["email"] == "ana.r@zlk.com"


@pytest.mark.parametrize(
    "email", ["", "no-at-sign", "a@b", "two words@x.co", "a@@b.co", "x" * 250 + "@b.co"]
)
def test_invalid_emails_are_400(
    session_factory: sessionmaker[Session], make_user: MakeUser, email: str
) -> None:
    client, who = client_for(session_factory)
    who.user_id = make_user(Role.ADMIN).id

    response = client.post(INVITES, json={"email": email, "role": "agent"})

    assert response.status_code == 400
    assert response.json()["error"]["code"] == "validation_failed"


def test_cannot_invite_an_existing_user_or_a_pending_invite(
    session_factory: sessionmaker[Session], make_user: MakeUser
) -> None:
    client, who = client_for(session_factory)
    who.user_id = make_user(Role.ADMIN).id
    make_user(Role.AGENT, email="kim@zlk.com")
    client.post(INVITES, json={"email": "new@zlk.com", "role": "agent"})

    for email in ("kim@zlk.com", "KIM@zlk.com", "new@zlk.com"):
        response = client.post(INVITES, json={"email": email, "role": "agent"})
        assert response.status_code == 409
        assert response.json()["error"]["code"] == "email_in_use"


def test_revoke_then_reinvite_and_revoking_twice_conflicts(
    session_factory: sessionmaker[Session], make_user: MakeUser
) -> None:
    client, who = client_for(session_factory)
    who.user_id = make_user(Role.ADMIN).id
    invite_id = client.post(INVITES, json={"email": "x@zlk.com", "role": "agent"}).json()["id"]

    revoked = client.post(f"{INVITES}/{invite_id}/revoke")
    assert revoked.status_code == 200 and revoked.json()["status"] == "revoked"
    again = client.post(f"{INVITES}/{invite_id}/revoke")
    assert again.status_code == 409 and again.json()["error"]["code"] == "invite_not_pending"
    assert client.post(INVITES, json={"email": "x@zlk.com", "role": "admin"}).status_code == 201
    with session_factory() as session:
        actions = [e.action for e in session.scalars(select(AuditLog).order_by(AuditLog.id))]
    assert actions == ["invite.created", "invite.revoked", "invite.created"]


def test_revoking_an_unknown_invite_is_404(
    session_factory: sessionmaker[Session], make_user: MakeUser
) -> None:
    import uuid

    client, who = client_for(session_factory)
    who.user_id = make_user(Role.ADMIN).id

    assert client.post(f"{INVITES}/{uuid.uuid4()}/revoke").status_code == 404


def test_old_pending_invites_show_as_expired_and_free_the_email(
    session_factory: sessionmaker[Session], make_user: MakeUser
) -> None:
    client, who = client_for(session_factory)
    who.user_id = make_user(Role.ADMIN).id
    client.post(INVITES, json={"email": "old@zlk.com", "role": "agent"})
    with session_factory() as session:
        session.execute(update(Invite).values(expires_at=datetime.now(UTC) - timedelta(days=1)))
        session.commit()

    assert client.get(INVITES).json()["items"][0]["status"] == "expired"
    assert client.post(INVITES, json={"email": "old@zlk.com", "role": "agent"}).status_code == 201


def test_invite_filters(session_factory: sessionmaker[Session], make_user: MakeUser) -> None:
    client, who = client_for(session_factory)
    who.user_id = make_user(Role.ADMIN).id
    client.post(INVITES, json={"email": "keep@zlk.com", "role": "agent"})
    gone = client.post(INVITES, json={"email": "gone@zlk.com", "role": "agent"}).json()["id"]
    client.post(f"{INVITES}/{gone}/revoke")

    assert [i["email"] for i in client.get(f"{INVITES}?status=pending").json()["items"]] == [
        "keep@zlk.com"
    ]
    assert [i["email"] for i in client.get(f"{INVITES}?q=GON").json()["items"]] == ["gone@zlk.com"]
    assert client.get(f"{INVITES}?status=bogus").status_code == 400


def test_the_database_allows_only_one_pending_invite_per_email(
    session_factory: sessionmaker[Session], make_user: MakeUser
) -> None:
    from sqlalchemy.exc import IntegrityError

    admin = make_user(Role.ADMIN)
    soon = datetime.now(UTC) + timedelta(days=1)
    with session_factory() as session:
        session.add(
            Invite(email="a@zlk.com", role=Role.AGENT, invited_by=admin.id, expires_at=soon)
        )
        session.commit()
        session.add(
            Invite(email="a@zlk.com", role=Role.ADMIN, invited_by=admin.id, expires_at=soon)
        )
        with pytest.raises(IntegrityError):
            session.commit()


# --- roles and permissions ----------------------------------------------------------------


@pytest.mark.parametrize(
    ("role", "status"), [(Role.ADMIN, 200), (Role.TEAM_LEAD, 200), (Role.AGENT, 403)]
)
def test_roles_need_settings_view(
    session_factory: sessionmaker[Session], make_user: MakeUser, role: Role, status: int
) -> None:
    client, who = client_for(session_factory)
    who.user_id = make_user(role).id

    assert client.get("/api/v1/admin/roles").status_code == status


def test_roles_come_from_the_catalog_with_live_counts(
    session_factory: sessionmaker[Session], make_user: MakeUser
) -> None:
    client, who = client_for(session_factory)
    who.user_id = make_user(Role.ADMIN).id
    make_user(Role.AGENT)
    make_user(Role.AGENT)
    make_user(Role.AGENT, UserStatus.DEACTIVATED)  # not counted
    make_user(None, UserStatus.PENDING)  # not counted
    make_user(Role.TEAM_LEAD)

    body = client.get("/api/v1/admin/roles").json()

    roles = {r["key"]: r for r in body["roles"]}
    assert list(roles) == ["agent", "team_lead", "admin"]
    assert (
        roles["agent"]["user_count"],
        roles["team_lead"]["user_count"],
        roles["admin"]["user_count"],
    ) == (2, 1, 1)
    assert roles["team_lead"]["label"] == "Team Leader" and roles["admin"]["label"] == "Main Admin"
    for key, role in roles.items():
        assert set(role["permissions"]) == {p.value for p in ROLE_PERMISSIONS[Role(key)]}
        assert role["responsibilities"]
    permissions = {p["code"]: p for p in body["permissions"]}
    assert set(permissions) == {p.value for p in Permission}
    assert permissions["users.manage"]["allowed_roles"] == ["admin"]
    assert permissions["settings.propose"]["allowed_roles"] == ["team_lead"]
    assert permissions["requests.create"]["allowed_roles"] == ["agent", "team_lead"]


# --- /me ----------------------------------------------------------------------------------


@pytest.mark.parametrize("role", list(Role))
def test_me_returns_the_role_and_its_permissions(
    session_factory: sessionmaker[Session], make_user: MakeUser, role: Role
) -> None:
    client, who = client_for(session_factory)
    user = make_user(role)
    who.user_id = user.id

    body = client.get("/api/v1/me").json()

    assert (body["id"], body["role"]) == (str(user.id), role.value)
    assert set(body["permissions"]) == {p.value for p in ROLE_PERMISSIONS[role]}


def test_me_works_for_a_pending_user_with_no_permissions(
    session_factory: sessionmaker[Session], make_user: MakeUser
) -> None:
    client, who = client_for(session_factory)
    who.user_id = make_user(None, UserStatus.PENDING).id

    body = client.get("/api/v1/me").json()

    assert (body["status"], body["role"], body["permissions"]) == ("pending", None, [])


def test_me_for_a_disabled_user_has_no_permissions_even_with_a_stored_role(
    session_factory: sessionmaker[Session], make_user: MakeUser
) -> None:
    client, who = client_for(session_factory)
    who.user_id = make_user(Role.ADMIN, UserStatus.DEACTIVATED).id

    assert client.get("/api/v1/me").json()["permissions"] == []


def test_me_and_admin_routes_are_401_without_sign_in() -> None:
    from fastapi.testclient import TestClient

    from app.main import create_app

    client = TestClient(create_app(), headers={"X-Requested-With": "lk-ticket-hub"})

    for path in (
        "/api/v1/me",
        "/api/v1/admin/users",
        "/api/v1/admin/invites",
        "/api/v1/admin/roles",
    ):
        response = client.get(path)
        assert response.status_code == 401, path
        assert response.json()["error"]["code"] == "not_authenticated"


def test_listing_invites_in_the_same_session_that_created_them_works(
    session_factory: sessionmaker[Session], make_user: MakeUser
) -> None:
    """Regression: the expiry sweep compared naive and aware datetimes of session objects."""
    from app.models import InviteStatus
    from app.services import invites

    admin = make_user(Role.ADMIN)
    with session_factory() as session:
        actor = session.get(User, admin.id)
        assert actor is not None
        invites.create_invite(
            session, actor=actor, email="same.session@example.test", role=Role.AGENT
        )

        rows, total = invites.list_invites(session, q=None, status=None, page=1, page_size=10)

        assert total == 1 and rows[0].status is InviteStatus.PENDING
