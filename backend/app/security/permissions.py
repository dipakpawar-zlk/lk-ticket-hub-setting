"""The permission catalog: which role can do what (ADR-0006). The single source of truth.

Permissions belong to roles, never to individual users. The frontend reads this catalog from the
API and keeps no copy of its own. To change what a role can do, change it here and update the
tests in tests/test_permissions.py, which spell out the full table.
"""

from dataclasses import dataclass
from enum import StrEnum

from app.models.user import Role


class Permission(StrEnum):
    REQUESTS_CREATE = "requests.create"
    REQUESTS_VIEW_ALL = "requests.view_all"
    REQUESTS_REPLY = "requests.reply"
    REQUESTS_PICK_UP = "requests.pick_up"
    REQUESTS_RESOLVE = "requests.resolve"
    METRICS_VIEW = "metrics.view"
    SYNC_ISSUES_MANAGE = "sync_issues.manage"
    SETTINGS_VIEW = "settings.view"
    SETTINGS_PROPOSE = "settings.propose"
    SETTINGS_APPROVE = "settings.approve"
    REQUEST_TYPES_MANAGE = "request_types.manage"
    SLA_MANAGE = "sla.manage"
    USERS_MANAGE = "users.manage"
    AUDIT_VIEW = "audit.view"


PERMISSION_DESCRIPTIONS: dict[Permission, str] = {
    Permission.REQUESTS_CREATE: "Raise a request",
    Permission.REQUESTS_VIEW_ALL: "See all requests and their details",
    Permission.REQUESTS_REPLY: "Reply to a request that needs more info, add comments",
    Permission.REQUESTS_PICK_UP: "Pick up or assign a request",
    Permission.REQUESTS_RESOLVE: "Ask for info, Apply & Complete in Zoho, reject",
    Permission.METRICS_VIEW: "See the Metrics screen",
    Permission.SYNC_ISSUES_MANAGE: "See and retry Zoho sync issues",
    Permission.SETTINGS_VIEW: "See request types, SLA and hours in Settings",
    Permission.SETTINGS_PROPOSE: "Propose a Settings change for the Main Admin to approve",
    Permission.SETTINGS_APPROVE: "Approve or reject proposed Settings changes",
    Permission.REQUEST_TYPES_MANAGE: "Create, edit, publish and turn off request types directly",
    Permission.SLA_MANAGE: "Change SLA, business hours, time zone and holidays directly",
    Permission.USERS_MANAGE: "Settings: users, invites, roles and permissions",
    Permission.AUDIT_VIEW: "Search the audit log",
}

_AGENT = frozenset(
    {
        Permission.REQUESTS_CREATE,
        Permission.REQUESTS_VIEW_ALL,
        Permission.REQUESTS_REPLY,
    }
)

_TEAM_LEAD = _AGENT | {
    Permission.REQUESTS_PICK_UP,
    Permission.REQUESTS_RESOLVE,
    Permission.METRICS_VIEW,
    Permission.SYNC_ISSUES_MANAGE,
    Permission.SETTINGS_VIEW,
    Permission.SETTINGS_PROPOSE,
}

# The PRD (section 3) says the Admin neither raises requests nor applies changes to Zoho.
_ADMIN = frozenset(
    {
        Permission.REQUESTS_VIEW_ALL,
        Permission.REQUESTS_REPLY,
        Permission.REQUESTS_PICK_UP,
        Permission.METRICS_VIEW,
        Permission.SYNC_ISSUES_MANAGE,
        Permission.SETTINGS_VIEW,
        Permission.SETTINGS_APPROVE,
        Permission.REQUEST_TYPES_MANAGE,
        Permission.SLA_MANAGE,
        Permission.USERS_MANAGE,
        Permission.AUDIT_VIEW,
    }
)

ROLE_PERMISSIONS: dict[Role, frozenset[Permission]] = {
    Role.AGENT: _AGENT,
    Role.TEAM_LEAD: _TEAM_LEAD,
    Role.ADMIN: _ADMIN,
}


@dataclass(frozen=True)
class RoleInfo:
    label: str
    who: str
    responsibilities: tuple[str, ...]


ROLE_INFO: dict[Role, RoleInfo] = {
    Role.AGENT: RoleInfo(
        "Agent",
        "Team members who raise requests",
        (
            "Raise service requests for customers",
            "See all requests and reply when more information is needed",
        ),
    ),
    Role.TEAM_LEAD: RoleInfo(
        "Team Leader",
        "Team leads who review and resolve requests",
        (
            "Pick up, review and resolve requests, including Apply & Complete in Zoho",
            "See metrics and Zoho sync issues",
            "Propose SLA and request-type changes for the Main Admin to approve",
        ),
    ),
    Role.ADMIN: RoleInfo(
        "Main Admin",
        "Administrators who run the app",
        (
            "Manage users, invites and roles",
            "Change SLA, business hours and request types directly",
            "Approve or reject changes proposed by Team Leaders",
            "Search the audit log",
        ),
    ),
}


def permissions_for(role: Role | None) -> frozenset[Permission]:
    """What a role may do. A user with no role (still pending) may do nothing."""
    if role is None:
        return frozenset()
    return ROLE_PERMISSIONS[role]
