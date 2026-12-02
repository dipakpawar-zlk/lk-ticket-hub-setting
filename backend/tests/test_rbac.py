"""Server-side access control: three roles, bad accounts, and instant role changes."""

from collections.abc import Callable

import pytest
from fastapi import Depends, FastAPI
from fastapi.dependencies.models import Dependant
from fastapi.routing import APIRoute
from fastapi.testclient import TestClient
from sqlalchemy.orm import Session, sessionmaker

from app.errors import AppError
from app.main import create_app
from app.models import Role, User, UserStatus
from app.security.permissions import Permission, permissions_for
from app.security.rbac import (
    get_current_user,
    get_user_any_status,
    require_permission,
)
from tests.settings_app import client_for

MakeUser = Callable[..., User]


def test_without_sign_in_a_protected_route_is_401() -> None:
    """The real seam fails closed: no dev login, no default admin, no bypass."""
    app: FastAPI = create_app()

    @app.get("/protected", dependencies=[Depends(require_permission(Permission.USERS_MANAGE))])
    def protected() -> dict[str, bool]:
        return {"ok": True}

    response = TestClient(app).get("/protected", headers={"X-Requested-With": "lk-ticket-hub"})

    assert response.status_code == 401
    assert response.json()["error"]["code"] == "not_authenticated"


PUBLIC_ROUTES = {"/api/v1/health"}  # the only /api/v1 routes that may skip the access check


def _uses_access_check(dependant: Dependant) -> bool:
    return any(
        sub.call in (get_current_user, get_user_any_status) or _uses_access_check(sub)
        for sub in dependant.dependencies
    )


def _unprotected_routes(app: FastAPI) -> list[str]:
    return [
        route.path
        for route in app.routes
        if isinstance(route, APIRoute)
        and route.path.startswith("/api/v1")
        and route.path not in PUBLIC_ROUTES
        and not _uses_access_check(route.dependant)
    ]


def test_every_api_route_checks_access_unless_it_is_public() -> None:
    """PRD NFR: role checks on every endpoint. A new route that forgets one fails here."""
    assert _unprotected_routes(create_app()) == []


def test_the_route_check_notices_a_route_without_access_control() -> None:
    app = create_app()

    @app.get("/api/v1/admin/forgotten")
    def forgotten() -> dict[str, bool]:
        return {"ok": True}

    assert _unprotected_routes(app) == ["/api/v1/admin/forgotten"]


def test_pending_users_can_be_identified_but_not_treated_as_active(
    session_factory: sessionmaker[Session], make_user: MakeUser
) -> None:
    """`/me` will use `get_user_any_status`, so a pending user still gets through to it."""
    pending = make_user(None, UserStatus.PENDING)
    with session_factory() as session:
        assert get_user_any_status(pending.id, session).id == pending.id
        with pytest.raises(AppError) as refused:
            get_current_user(get_user_any_status(pending.id, session))
    assert refused.value.code == "account_not_active"


@pytest.mark.parametrize("role", list(Role))
@pytest.mark.parametrize("permission", list(Permission))
def test_endpoint_allows_exactly_the_roles_that_hold_the_permission(
    session_factory: sessionmaker[Session],
    make_user: MakeUser,
    role: Role,
    permission: Permission,
) -> None:
    client, who = client_for(session_factory)
    who.user_id = make_user(role).id

    response = client.get(f"/api/v1/probe/{permission.value}")

    if permission in permissions_for(role):
        assert response.status_code == 200
    else:
        assert response.status_code == 403
        assert response.json()["error"]["code"] == "permission_denied"
        assert response.json()["error"]["details"] == {"required": [permission.value]}


def test_unknown_user_is_401(session_factory: sessionmaker[Session]) -> None:
    client, _ = client_for(session_factory)  # signed in as an id with no row

    response = client.get(f"/api/v1/probe/{Permission.USERS_MANAGE.value}")

    assert response.status_code == 401
    assert response.json()["error"]["code"] == "not_authenticated"


@pytest.mark.parametrize(
    ("role", "status"),
    [
        (None, UserStatus.PENDING),
        (Role.ADMIN, UserStatus.PENDING),
        (Role.ADMIN, UserStatus.DEACTIVATED),
        (Role.TEAM_LEAD, UserStatus.DEACTIVATED),
        (None, UserStatus.ACTIVE),
    ],
)
def test_pending_disabled_or_role_less_users_are_refused(
    session_factory: sessionmaker[Session],
    make_user: MakeUser,
    role: Role | None,
    status: UserStatus,
) -> None:
    client, who = client_for(session_factory)
    who.user_id = make_user(role, status).id

    response = client.get(f"/api/v1/probe/{Permission.REQUESTS_CREATE.value}")

    assert response.status_code == 403
    assert response.json()["error"]["code"] == "account_not_active"


def _update(factory: sessionmaker[Session], user_id: object, **changes: object) -> None:
    with factory() as session:
        user = session.get(User, user_id)
        assert user is not None
        for name, value in changes.items():
            setattr(user, name, value)
        session.commit()


@pytest.mark.parametrize("new_role", [Role.AGENT, Role.TEAM_LEAD])
def test_demoting_an_admin_blocks_admin_routes_on_the_next_request(
    session_factory: sessionmaker[Session], make_user: MakeUser, new_role: Role
) -> None:
    client, who = client_for(session_factory)
    admin = make_user(Role.ADMIN)
    who.user_id = admin.id
    url = f"/api/v1/probe/{Permission.USERS_MANAGE.value}"
    assert client.get(url).status_code == 200  # works as admin

    _update(session_factory, admin.id, role=new_role)

    # The same user, the same URL, no new sign-in: refused.
    assert client.get(url).status_code == 403
    assert client.get(f"/api/v1/probe/{Permission.SLA_MANAGE.value}").status_code == 403
    assert client.get(f"/api/v1/probe/{Permission.SETTINGS_APPROVE.value}").status_code == 403


def test_team_lead_demoted_to_agent_loses_team_lead_routes(
    session_factory: sessionmaker[Session], make_user: MakeUser
) -> None:
    client, who = client_for(session_factory)
    lead = make_user(Role.TEAM_LEAD)
    who.user_id = lead.id
    url = f"/api/v1/probe/{Permission.SETTINGS_PROPOSE.value}"
    assert client.get(url).status_code == 200

    _update(session_factory, lead.id, role=Role.AGENT)

    assert client.get(url).status_code == 403
    assert client.get(f"/api/v1/probe/{Permission.REQUESTS_CREATE.value}").status_code == 200


def test_promoting_an_agent_grants_the_new_permissions_immediately(
    session_factory: sessionmaker[Session], make_user: MakeUser
) -> None:
    client, who = client_for(session_factory)
    agent = make_user(Role.AGENT)
    who.user_id = agent.id
    url = f"/api/v1/probe/{Permission.SETTINGS_PROPOSE.value}"
    assert client.get(url).status_code == 403

    _update(session_factory, agent.id, role=Role.TEAM_LEAD)

    assert client.get(url).status_code == 200


def test_disabling_a_user_blocks_them_on_the_next_request(
    session_factory: sessionmaker[Session], make_user: MakeUser
) -> None:
    client, who = client_for(session_factory)
    admin = make_user(Role.ADMIN)
    who.user_id = admin.id
    url = f"/api/v1/probe/{Permission.USERS_MANAGE.value}"
    assert client.get(url).status_code == 200

    _update(session_factory, admin.id, status=UserStatus.DEACTIVATED)

    response = client.get(url)
    assert response.status_code == 403
    assert response.json()["error"]["code"] == "account_not_active"
