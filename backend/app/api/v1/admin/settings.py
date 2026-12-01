"""GET and PUT /admin/settings: SLA, business hours, time zone and holidays (PRD E4)."""

from typing import Annotated

from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session

from app.db import get_session
from app.models import User
from app.schemas.sla import SettingsIn, SettingsOut
from app.security.permissions import Permission
from app.security.rbac import require_permission
from app.services import sla_settings

router = APIRouter(tags=["admin: settings"])

DbSession = Annotated[Session, Depends(get_session)]


@router.get("/settings", response_model=SettingsOut)
def get_settings_(
    _: Annotated[User, Depends(require_permission(Permission.SETTINGS_VIEW))], session: DbSession
) -> SettingsOut:
    return sla_settings.to_out(session)


@router.put("/settings", response_model=SettingsOut)
def put_settings(
    body: SettingsIn,
    actor: Annotated[User, Depends(require_permission(Permission.SLA_MANAGE))],
    session: DbSession,
) -> SettingsOut:
    return sla_settings.save_settings(session, actor=actor, data=body)
