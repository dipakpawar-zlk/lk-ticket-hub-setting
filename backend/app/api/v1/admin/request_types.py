"""Settings -> Request types: list, create, draft, check, publish, activate, Zoho Lead fields."""

import uuid
from typing import Annotated

from fastapi import APIRouter, Depends, status
from sqlalchemy.orm import Session

from app.db import get_session
from app.models import User
from app.schemas.request_types import (
    DraftSave,
    LeadFieldOut,
    TypeCreate,
    TypeDetail,
    TypeSummary,
    ValidationOut,
)
from app.security.permissions import Permission
from app.security.rbac import require_permission
from app.services import request_types as service
from app.zoho.tokens import ZohoTokenProvider, get_token_provider

router = APIRouter(tags=["admin: request types"])

DbSession = Annotated[Session, Depends(get_session)]
Viewer = Annotated[User, Depends(require_permission(Permission.SETTINGS_VIEW))]
Manager = Annotated[User, Depends(require_permission(Permission.REQUEST_TYPES_MANAGE))]
Tokens = Annotated[ZohoTokenProvider, Depends(get_token_provider)]


@router.get("/request-types", response_model=list[TypeSummary])
def list_types(_: Viewer, session: DbSession) -> list[TypeSummary]:
    return service.list_types(session)


@router.post("/request-types", response_model=TypeDetail, status_code=status.HTTP_201_CREATED)
def create_type(body: TypeCreate, actor: Manager, session: DbSession) -> TypeDetail:
    return service.create_type(session, actor=actor, data=body)


@router.get("/request-types/{type_id}", response_model=TypeDetail)
def get_type(type_id: uuid.UUID, _: Viewer, session: DbSession) -> TypeDetail:
    return service.get_detail(session, type_id)


@router.put("/request-types/{type_id}/draft", response_model=TypeDetail)
def save_draft(
    type_id: uuid.UUID, body: DraftSave, actor: Manager, session: DbSession
) -> TypeDetail:
    return service.save_draft(session, actor=actor, type_id=type_id, data=body)


@router.post("/request-types/{type_id}/validate", response_model=ValidationOut)
def validate_draft(
    type_id: uuid.UUID, actor: Viewer, session: DbSession, tokens: Tokens
) -> ValidationOut:
    fields = service.get_lead_fields(session, user=actor, provider=tokens, refresh=True)
    return service.validate_draft(session, type_id=type_id, zoho_fields=fields)


@router.post("/request-types/{type_id}/publish", response_model=TypeDetail)
def publish(type_id: uuid.UUID, actor: Manager, session: DbSession, tokens: Tokens) -> TypeDetail:
    fields = service.get_lead_fields(session, user=actor, provider=tokens, refresh=True)
    return service.publish(session, actor=actor, type_id=type_id, zoho_fields=fields)


@router.post("/request-types/{type_id}/activate", response_model=TypeDetail)
def activate(type_id: uuid.UUID, actor: Manager, session: DbSession) -> TypeDetail:
    return service.set_active(session, actor=actor, type_id=type_id, active=True)


@router.post("/request-types/{type_id}/deactivate", response_model=TypeDetail)
def deactivate(type_id: uuid.UUID, actor: Manager, session: DbSession) -> TypeDetail:
    return service.set_active(session, actor=actor, type_id=type_id, active=False)


@router.get("/zoho/lead-fields", response_model=list[LeadFieldOut])
def lead_fields(
    actor: Viewer, session: DbSession, tokens: Tokens, refresh: bool = False
) -> list[LeadFieldOut]:
    fields = service.get_lead_fields(session, user=actor, provider=tokens, refresh=refresh)
    return service.lead_fields_out(fields)
