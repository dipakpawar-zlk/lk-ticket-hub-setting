"""Change proposals: a Team Leader proposes, a Main Admin approves or rejects (ADR-0006, PRD E5).

Approving re-checks that nothing changed since the proposal, applies the change through the SAME
service function an admin uses directly, and records the approval, all in one transaction. If any
step fails, nothing is saved.
"""

import uuid
from datetime import UTC, datetime
from typing import Any

from pydantic import BaseModel, ValidationError
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.errors import AppError
from app.models import ChangeProposal, ProposalEntity, ProposalStatus, User
from app.schemas.proposals import (
    Person,
    ProposalCreate,
    ProposalDetail,
    ProposalOut,
)
from app.schemas.request_types import Definition, DraftSave, TypeCreate
from app.schemas.sla import SettingsIn
from app.security.permissions import Permission, permissions_for
from app.services import request_types as types_service
from app.services import sla_settings
from app.services.audit import record_audit
from app.zoho.fields import ZohoLeadField

# Turning a type on or off depends only on its on/off state and published version.
STATE_ACTIONS = {"activate", "deactivate"}

VALID_ACTIONS: dict[ProposalEntity, set[str]] = {
    ProposalEntity.SETTINGS: {"update"},
    ProposalEntity.REQUEST_TYPE: {"create", "save_draft", "publish", "activate", "deactivate"},
}


def _validated[M: BaseModel](model: type[M], payload: dict[str, Any]) -> M:
    try:
        return model.model_validate(payload)
    except ValidationError as error:
        fields = [
            {"field": "payload." + ".".join(str(p) for p in e["loc"]), "message": e["msg"]}
            for e in error.errors()
        ]
        raise AppError(
            400, "validation_failed", "Some values are not valid.", {"fields": fields}
        ) from None


def _utc(moment: datetime) -> datetime:
    return moment if moment.tzinfo else moment.replace(tzinfo=UTC)


def _person(session: Session, user_id: uuid.UUID) -> Person:
    user = session.get(User, user_id)
    return Person(id=user_id, name=user.full_name if user else "Unknown user")


def _out(session: Session, row: ChangeProposal) -> ProposalOut:
    return ProposalOut(
        id=row.id,
        entity_type=row.entity_type,
        entity_id=row.entity_id,
        action=row.action,
        summary=row.summary,
        status=row.status,
        proposed_by=_person(session, row.proposed_by),
        proposed_at=_utc(row.proposed_at),
        reviewed_by=_person(session, row.reviewed_by) if row.reviewed_by else None,
        reviewed_at=_utc(row.reviewed_at) if row.reviewed_at else None,
        review_note=row.review_note,
    )


def _row(session: Session, proposal_id: uuid.UUID, *, lock: bool = False) -> ChangeProposal:
    query = select(ChangeProposal).where(ChangeProposal.id == proposal_id)
    row = session.scalar(query.with_for_update() if lock else query)
    if row is None:
        raise AppError(404, "not_found", "That proposal doesn't exist.")
    return row


def _can_see_all(viewer: User) -> bool:
    return Permission.SETTINGS_APPROVE in permissions_for(viewer.role)


def _visible_row(session: Session, viewer: User, proposal_id: uuid.UUID) -> ChangeProposal:
    row = _row(session, proposal_id)
    if not _can_see_all(viewer) and row.proposed_by != viewer.id:
        raise AppError(
            404, "not_found", "That proposal doesn't exist."
        )  # not yours: same as missing
    return row


# --- the thing a proposal is about, as it is now -------------------------------------------------


def _current_token(session: Session, row: ChangeProposal) -> str | None:
    if row.entity_type is ProposalEntity.SETTINGS:
        return sla_settings.fingerprint(sla_settings.get_current(session))
    if row.entity_id is None:
        return None
    return types_service.token_for(
        types_service.get_row(session, row.entity_id),
        state_only=row.action in STATE_ACTIONS,
    )


def _current_snapshot(session: Session, row: ChangeProposal) -> dict[str, Any] | None:
    if row.entity_type is ProposalEntity.SETTINGS:
        return sla_settings.get_current(session).model_dump(mode="json")
    if row.entity_id is None:
        return None
    detail = types_service.get_detail(session, row.entity_id)
    return {
        "name": detail.name,
        "description": detail.description,
        "is_active": detail.is_active,
        "current_version": detail.current_version,
        "draft": detail.draft,
        "current_definition": detail.current_definition,
    }


# --- submitting ----------------------------------------------------------------------------------


def precheck(data: ProposalCreate) -> None:
    """The cheap checks that need no database or Zoho, so a bad request is refused before either."""
    if data.action not in VALID_ACTIONS[data.entity_type]:
        raise AppError(400, "invalid_proposal", "That kind of change can't be proposed.")
    if data.entity_type is ProposalEntity.SETTINGS and data.entity_id is not None:
        raise AppError(400, "invalid_proposal", "Settings changes don't refer to a request type.")
    if data.entity_type is ProposalEntity.REQUEST_TYPE:
        if data.action == "create" and data.entity_id is not None:
            raise AppError(400, "invalid_proposal", "A new type doesn't refer to an existing one.")
        if data.action != "create" and data.entity_id is None:
            raise AppError(400, "invalid_proposal", "Say which request type this is about.")


def create_proposal(
    session: Session,
    *,
    actor: User,
    data: ProposalCreate,
    zoho_fields: list[ZohoLeadField] | None,
) -> ProposalOut:
    precheck(data)
    base: str | None = None
    payload: dict[str, Any] = {}
    entity_id = data.entity_id

    if data.entity_type is ProposalEntity.SETTINGS:
        if entity_id is not None:
            raise AppError(
                400, "invalid_proposal", "Settings changes don't refer to a request type."
            )
        values = _validated(SettingsIn, data.payload)
        current = sla_settings.get_current(session)
        if sla_settings.fingerprint(values) == sla_settings.fingerprint(current):
            raise AppError(409, "no_change", "These are already the current settings.")
        payload = values.model_dump(mode="json")
        base = sla_settings.fingerprint(current)
        summary = "Change SLA and business hours"
    elif data.action == "create":
        if entity_id is not None:
            raise AppError(400, "invalid_proposal", "A new type doesn't refer to an existing one.")
        new = _validated(TypeCreate, data.payload)
        if types_service.key_exists(session, new.key):
            raise AppError(409, "key_in_use", "That key is already used by another type.")
        payload = new.model_dump(mode="json")
        summary = f"Create request type {new.name}"
    else:
        if entity_id is None:
            raise AppError(400, "invalid_proposal", "Say which request type this is about.")
        type_row = types_service.get_row(session, entity_id)
        base = types_service.token_for(type_row, state_only=data.action in STATE_ACTIONS)
        if data.action == "save_draft":
            draft = _validated(DraftSave, data.payload)
            payload = draft.model_dump(mode="json", by_alias=True)
            summary = f"Save draft of {type_row.name}"
        elif data.action == "publish":
            if type_row.draft_definition is None:
                raise AppError(409, "no_draft", "There are no saved draft changes to publish.")
            problems = types_service.check_definition(
                Definition.model_validate(type_row.draft_definition), zoho_fields or []
            )
            if problems:
                raise AppError(
                    400,
                    "publish_validation_failed",
                    "This request type can't be published yet. Fix the problems first.",
                    {"problems": [p.model_dump() for p in problems]},
                )
            summary = f"Publish {type_row.name}"
        else:
            turn_on = data.action == "activate"
            if turn_on and type_row.current_version_id is None:
                raise AppError(
                    409, "not_published", "Publish this request type before turning it on."
                )
            if type_row.is_active == turn_on:
                raise AppError(
                    409, "no_change", f"It is already turned {'on' if turn_on else 'off'}."
                )
            summary = f"Turn {'on' if turn_on else 'off'} {type_row.name}"

    same = session.scalars(
        select(ChangeProposal).where(
            ChangeProposal.proposed_by == actor.id,
            ChangeProposal.status == ProposalStatus.PENDING,
            ChangeProposal.entity_type == data.entity_type,
            ChangeProposal.entity_id == entity_id,
            ChangeProposal.action == data.action,
        )
    ).all()
    if any(other.payload == payload for other in same):
        raise AppError(
            409, "duplicate_proposal", "You already sent this change. It is waiting for approval."
        )

    row = ChangeProposal(
        entity_type=data.entity_type,
        entity_id=entity_id,
        action=data.action,
        payload=payload,
        base_version=base,
        summary=summary,
        status=ProposalStatus.PENDING,
        proposed_by=actor.id,
    )
    session.add(row)
    session.flush()
    record_audit(
        session,
        actor_user_id=actor.id,
        action="proposal.created",
        entity_type="proposal",
        entity_id=str(row.id),
        after={
            "target": data.entity_type.value,
            "action": data.action,
            "target_id": str(entity_id) if entity_id else None,
            "summary": summary,
        },
    )
    session.commit()
    return _out(session, row)


# --- reading -------------------------------------------------------------------------------------


def list_proposals(
    session: Session, *, viewer: User, status: ProposalStatus | None
) -> list[ProposalOut]:
    query = select(ChangeProposal).order_by(ChangeProposal.proposed_at.desc())
    if status is not None:
        query = query.where(ChangeProposal.status == status)
    if not _can_see_all(viewer):
        query = query.where(ChangeProposal.proposed_by == viewer.id)
    return [_out(session, row) for row in session.scalars(query).all()]


def get_proposal(session: Session, *, viewer: User, proposal_id: uuid.UUID) -> ProposalDetail:
    row = _visible_row(session, viewer, proposal_id)
    stale = (
        row.status is ProposalStatus.PENDING and _current_token(session, row) != row.base_version
    )
    return ProposalDetail(
        **_out(session, row).model_dump(),
        proposed=row.payload,
        current=_current_snapshot(session, row),
        stale=stale,
    )


def needs_zoho(session: Session, proposal_id: uuid.UUID) -> bool:
    """Approving a publish re-checks the draft against Zoho, so it needs the approver's token."""
    row = _row(session, proposal_id)
    return row.status is ProposalStatus.PENDING and row.action == "publish"


# --- deciding ------------------------------------------------------------------------------------


def _apply(
    session: Session, *, actor: User, row: ChangeProposal, zoho_fields: list[ZohoLeadField]
) -> uuid.UUID | None:
    if row.entity_type is ProposalEntity.SETTINGS:
        sla_settings.save_settings(
            session, actor=actor, data=SettingsIn.model_validate(row.payload), commit=False
        )
        return None
    if row.action == "create":
        created = types_service.create_type(
            session, actor=actor, data=TypeCreate.model_validate(row.payload), commit=False
        )
        return created.id
    if row.entity_id is None:
        raise AppError(400, "invalid_proposal", "This proposal doesn't say which type it is about.")
    if row.action == "save_draft":
        types_service.save_draft(
            session,
            actor=actor,
            type_id=row.entity_id,
            data=DraftSave.model_validate(row.payload),
            commit=False,
        )
    elif row.action == "publish":
        types_service.publish(
            session, actor=actor, type_id=row.entity_id, zoho_fields=zoho_fields, commit=False
        )
    else:
        types_service.set_active(
            session,
            actor=actor,
            type_id=row.entity_id,
            active=row.action == "activate",
            commit=False,
        )
    return row.entity_id


def approve(
    session: Session,
    *,
    actor: User,
    proposal_id: uuid.UUID,
    zoho_fields: list[ZohoLeadField] | None,
) -> ProposalOut:
    row = _row(session, proposal_id, lock=True)
    if row.status is not ProposalStatus.PENDING:
        raise AppError(
            409, "proposal_not_pending", f"This proposal was already {row.status.value}."
        )
    if row.proposed_by == actor.id:
        raise AppError(403, "cannot_review_own", "You can't approve your own proposal.")
    if _current_token(session, row) != row.base_version:
        raise AppError(
            409,
            "proposal_stale",
            "This changed after the proposal was made. Reject it and ask for a new proposal.",
        )
    try:
        applied_id = _apply(session, actor=actor, row=row, zoho_fields=zoho_fields or [])
        if row.action == "create":
            row.entity_id = applied_id
        row.status = ProposalStatus.APPROVED
        row.reviewed_by = actor.id
        row.reviewed_at = datetime.now(UTC)
        record_audit(
            session,
            actor_user_id=actor.id,
            action="proposal.approved",
            entity_type="proposal",
            entity_id=str(row.id),
            before={"status": ProposalStatus.PENDING.value},
            after={
                "status": ProposalStatus.APPROVED.value,
                "action": row.action,
                "proposed_by": str(row.proposed_by),
            },
        )
        session.commit()
    except AppError:
        session.rollback()  # nothing from this approval is kept
        raise
    return _out(session, row)


def reject(session: Session, *, actor: User, proposal_id: uuid.UUID, reason: str) -> ProposalOut:
    row = _row(session, proposal_id, lock=True)
    if row.status is not ProposalStatus.PENDING:
        raise AppError(
            409, "proposal_not_pending", f"This proposal was already {row.status.value}."
        )
    row.status = ProposalStatus.REJECTED
    row.reviewed_by = actor.id
    row.reviewed_at = datetime.now(UTC)
    row.review_note = reason
    record_audit(
        session,
        actor_user_id=actor.id,
        action="proposal.rejected",
        entity_type="proposal",
        entity_id=str(row.id),
        before={"status": ProposalStatus.PENDING.value},
        after={"status": ProposalStatus.REJECTED.value, "reason": reason},
    )
    session.commit()
    return _out(session, row)


def withdraw(session: Session, *, actor: User, proposal_id: uuid.UUID) -> ProposalOut:
    row = _visible_row(session, actor, proposal_id)
    row = _row(session, proposal_id, lock=True)
    if row.proposed_by != actor.id:
        raise AppError(
            403, "not_your_proposal", "Only the person who proposed this can withdraw it."
        )
    if row.status is not ProposalStatus.PENDING:
        raise AppError(
            409, "proposal_not_pending", f"This proposal was already {row.status.value}."
        )
    row.status = ProposalStatus.WITHDRAWN
    record_audit(
        session,
        actor_user_id=actor.id,
        action="proposal.withdrawn",
        entity_type="proposal",
        entity_id=str(row.id),
        before={"status": ProposalStatus.PENDING.value},
        after={"status": ProposalStatus.WITHDRAWN.value},
    )
    session.commit()
    return _out(session, row)
