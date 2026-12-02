"""GET/POST /admin/invites and POST /admin/invites/{id}/revoke."""

import uuid
from typing import Annotated

from fastapi import APIRouter, Depends, Query, status
from sqlalchemy.orm import Session

from app.db import get_session
from app.models import Invite, InviteStatus, User
from app.schemas.admin import InviteCreate, InviteOut
from app.schemas.common import Page
from app.security.permissions import Permission
from app.security.rbac import require_permission
from app.services import invites as invites_service
from app.services.invites import as_utc

router = APIRouter(tags=["admin: invites"])

Actor = Annotated[User, Depends(require_permission(Permission.USERS_MANAGE))]
DbSession = Annotated[Session, Depends(get_session)]


def _out(invite: Invite) -> InviteOut:
    return InviteOut(
        id=invite.id,
        email=invite.email,
        role=invite.role,
        status=invite.status,
        created_at=as_utc(invite.created_at),
        expires_at=as_utc(invite.expires_at),
    )


@router.get("/invites", response_model=Page[InviteOut])
def list_invites(
    _: Actor,
    session: DbSession,
    q: Annotated[str | None, Query(max_length=100)] = None,
    status: InviteStatus | None = None,
    page: Annotated[int, Query(ge=1)] = 1,
    page_size: Annotated[int, Query(ge=1, le=200)] = 25,
) -> Page[InviteOut]:
    rows, total = invites_service.list_invites(
        session, q=q, status=status, page=page, page_size=page_size
    )
    return Page(items=[_out(i) for i in rows], total=total, page=page, page_size=page_size)


@router.post("/invites", response_model=InviteOut, status_code=status.HTTP_201_CREATED)
def create_invite(body: InviteCreate, actor: Actor, session: DbSession) -> InviteOut:
    return _out(
        invites_service.create_invite(session, actor=actor, email=body.email, role=body.role)
    )


@router.post("/invites/{invite_id}/revoke", response_model=InviteOut)
def revoke_invite(invite_id: uuid.UUID, actor: Actor, session: DbSession) -> InviteOut:
    return _out(invites_service.revoke_invite(session, actor=actor, invite_id=invite_id))
