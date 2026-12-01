"""Server-side access control. Use `require_permission` on every Settings endpoint (ADR-0006).

    @router.get("/users")
    def list_users(user: Annotated[User, Depends(require_permission(Permission.USERS_MANAGE))]): ...

The user, their role and their status are loaded from the database on every request. Nothing is
trusted from the browser, a cookie or an old token, so demoting or disabling someone blocks them
on their next call, even if they open an old URL.
"""

import uuid
from collections.abc import Callable
from typing import Annotated

from fastapi import Depends
from sqlalchemy.orm import Session

from app.db import get_session
from app.errors import AppError
from app.models.user import User, UserStatus
from app.security.current_user import get_current_user_id
from app.security.permissions import Permission, permissions_for


def get_user_any_status(
    user_id: Annotated[uuid.UUID, Depends(get_current_user_id)],
    session: Annotated[Session, Depends(get_session)],
) -> User:
    """The signed-in user, re-read from the database, whatever their status.

    For `/me` and `/auth/*`, which pending users may call (docs/04-api.md). Everything else
    should use `get_current_user` or `require_permission`.
    """
    user = session.get(User, user_id)
    if user is None:
        raise AppError(401, "not_authenticated", "Please sign in again.")
    return user


def get_current_user(user: Annotated[User, Depends(get_user_any_status)]) -> User:
    """The signed-in, active user with a role. Pending and disabled users are refused."""
    if user.status is not UserStatus.ACTIVE or user.role is None:
        raise AppError(403, "account_not_active", "Your account isn't active. Ask an admin.")
    return user


def require_permission(*needed: Permission) -> Callable[[User], User]:
    """A dependency that allows the request only if the user's current role has every permission."""

    def dependency(user: Annotated[User, Depends(get_current_user)]) -> User:
        granted = permissions_for(user.role)
        if any(permission not in granted for permission in needed):
            raise AppError(
                403,
                "permission_denied",
                "Your role doesn't allow this action.",
                {"required": [permission.value for permission in needed]},
            )
        return user

    return dependency
