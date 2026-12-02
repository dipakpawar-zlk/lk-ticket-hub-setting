"""GET /me: who the caller is, their role and what that role may do.

Pending users may call this (docs/04-api.md), so it uses `get_user_any_status`. The frontend uses
the permissions only to decide what to show. The server still checks every call.
"""

from typing import Annotated

from fastapi import APIRouter, Depends

from app.models import User, UserStatus
from app.schemas.admin import MeOut
from app.security.permissions import ROLE_INFO, permissions_for
from app.security.rbac import get_user_any_status

router = APIRouter(tags=["auth"])


@router.get("/me", response_model=MeOut)
def me(user: Annotated[User, Depends(get_user_any_status)]) -> MeOut:
    # A user who is not active has no permissions, whatever role is stored.
    granted = permissions_for(user.role) if user.status is UserStatus.ACTIVE else frozenset()
    return MeOut(
        id=user.id,
        name=user.full_name,
        email=user.email,
        role=user.role,
        role_label=ROLE_INFO[user.role].label if user.role else None,
        status=user.status,
        permissions=sorted(p.value for p in granted),
    )
