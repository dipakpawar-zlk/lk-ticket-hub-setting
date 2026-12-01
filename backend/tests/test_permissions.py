"""The catalog, written out in full. If a role gains or loses a permission, this must change too."""

import pytest

from app.models import Role
from app.security.permissions import (
    PERMISSION_DESCRIPTIONS,
    ROLE_INFO,
    Permission,
    permissions_for,
)

P = Permission

EXPECTED: dict[Role, set[Permission]] = {
    Role.AGENT: {P.REQUESTS_CREATE, P.REQUESTS_VIEW_ALL, P.REQUESTS_REPLY},
    Role.TEAM_LEAD: {
        P.REQUESTS_CREATE,
        P.REQUESTS_VIEW_ALL,
        P.REQUESTS_REPLY,
        P.REQUESTS_PICK_UP,
        P.REQUESTS_RESOLVE,
        P.METRICS_VIEW,
        P.SYNC_ISSUES_MANAGE,
        P.SETTINGS_VIEW,
        P.SETTINGS_PROPOSE,
    },
    Role.ADMIN: {
        P.REQUESTS_VIEW_ALL,
        P.REQUESTS_REPLY,
        P.REQUESTS_PICK_UP,
        P.METRICS_VIEW,
        P.SYNC_ISSUES_MANAGE,
        P.SETTINGS_VIEW,
        P.SETTINGS_APPROVE,
        P.REQUEST_TYPES_MANAGE,
        P.SLA_MANAGE,
        P.USERS_MANAGE,
        P.AUDIT_VIEW,
    },
}


@pytest.mark.parametrize("role", list(Role))
def test_each_role_has_exactly_the_documented_permissions(role: Role) -> None:
    assert set(permissions_for(role)) == EXPECTED[role]


def test_no_role_means_no_permissions() -> None:
    assert permissions_for(None) == frozenset()


def test_agent_has_no_administrative_permissions() -> None:
    admin_only = {
        P.USERS_MANAGE,
        P.SLA_MANAGE,
        P.REQUEST_TYPES_MANAGE,
        P.SETTINGS_APPROVE,
        P.SETTINGS_PROPOSE,
        P.SETTINGS_VIEW,
        P.AUDIT_VIEW,
    }
    assert not admin_only & set(permissions_for(Role.AGENT))


def test_team_lead_cannot_manage_users_or_approve_changes() -> None:
    granted = permissions_for(Role.TEAM_LEAD)
    assert P.USERS_MANAGE not in granted
    assert P.SETTINGS_APPROVE not in granted
    assert P.SLA_MANAGE not in granted
    assert P.REQUEST_TYPES_MANAGE not in granted


def test_admin_does_not_propose_and_is_not_a_team_lead() -> None:
    assert P.SETTINGS_PROPOSE not in permissions_for(Role.ADMIN)
    assert P.REQUESTS_RESOLVE not in permissions_for(Role.ADMIN)


def test_every_permission_and_role_is_described() -> None:
    assert set(PERMISSION_DESCRIPTIONS) == set(Permission)
    assert set(ROLE_INFO) == set(Role)
