"""GET /admin/roles: the roles, the permission catalog and user counts."""

from typing import Annotated

from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session

from app.db import get_session
from app.models import User
from app.schemas.admin import RolesOut
from app.security.permissions import Permission
from app.security.rbac import require_permission
from app.services.roles import roles_overview

router = APIRouter(tags=["admin: roles"])


@router.get("/roles", response_model=RolesOut)
def get_roles(
    _: Annotated[User, Depends(require_permission(Permission.SETTINGS_VIEW))],
    session: Annotated[Session, Depends(get_session)],
) -> RolesOut:
    return roles_overview(session)
