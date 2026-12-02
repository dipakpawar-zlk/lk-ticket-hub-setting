"""The roles and permissions screen: built from the central catalog plus live user counts."""

from sqlalchemy.orm import Session

from app.models import Role
from app.schemas.admin import PermissionOut, RoleOut, RolesOut
from app.security.permissions import (
    PERMISSION_DESCRIPTIONS,
    ROLE_INFO,
    ROLE_PERMISSIONS,
    Permission,
)
from app.services.users import count_by_role


def roles_overview(session: Session) -> RolesOut:
    counts = count_by_role(session)
    roles = [
        RoleOut(
            key=role,
            label=ROLE_INFO[role].label,
            who=ROLE_INFO[role].who,
            responsibilities=list(ROLE_INFO[role].responsibilities),
            permissions=[p.value for p in Permission if p in ROLE_PERMISSIONS[role]],
            user_count=counts.get(role, 0),
        )
        for role in Role
    ]
    permissions = [
        PermissionOut(
            code=permission.value,
            description=PERMISSION_DESCRIPTIONS[permission],
            allowed_roles=[role for role in Role if permission in ROLE_PERMISSIONS[role]],
        )
        for permission in Permission
    ]
    return RolesOut(roles=roles, permissions=permissions)
