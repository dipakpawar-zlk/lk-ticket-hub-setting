"""GET /admin/users and PATCH /admin/users/{id}: who can use the app, and their role."""

import uuid
from typing import Annotated

from fastapi import APIRouter, Depends, Query
from sqlalchemy.orm import Session

from app.db import get_session
from app.models import Role, User, UserStatus
from app.schemas.admin import UserOut, UserUpdate
from app.schemas.common import Page
from app.security.permissions import Permission
from app.security.rbac import require_permission
from app.services import users as users_service

router = APIRouter(tags=["admin: users"])

Actor = Annotated[User, Depends(require_permission(Permission.USERS_MANAGE))]
DbSession = Annotated[Session, Depends(get_session)]


def _out(user: User, actor: User) -> UserOut:
    return UserOut(
        id=user.id,
        email=user.email,
        name=user.full_name,
        role=user.role,
        suggested_role=user.suggested_role,
        status=user.status,
        is_me=user.id == actor.id,
    )


@router.get("/users", response_model=Page[UserOut])
def list_users(
    actor: Actor,
    session: DbSession,
    q: Annotated[str | None, Query(max_length=100)] = None,
    status: UserStatus | None = None,
    role: Role | None = None,
    page: Annotated[int, Query(ge=1)] = 1,
    page_size: Annotated[int, Query(ge=1, le=200)] = 25,
) -> Page[UserOut]:
    rows, total = users_service.list_users(
        session, q=q, status=status, role=role, page=page, page_size=page_size
    )
    return Page(items=[_out(u, actor) for u in rows], total=total, page=page, page_size=page_size)


@router.patch("/users/{user_id}", response_model=UserOut)
def update_user(user_id: uuid.UUID, body: UserUpdate, actor: Actor, session: DbSession) -> UserOut:
    user = users_service.update_user(
        session,
        actor=actor,
        user_id=user_id,
        new_role=body.role,
        new_status=UserStatus(body.status) if body.status else None,
    )
    return _out(user, actor)
