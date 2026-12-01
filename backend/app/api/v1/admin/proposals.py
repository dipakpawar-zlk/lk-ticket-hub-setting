"""Settings change approvals: propose, list, review, approve, reject, withdraw (PRD E5)."""

import uuid
from typing import Annotated

from fastapi import APIRouter, Depends, status
from sqlalchemy.orm import Session

from app.db import get_session
from app.models import ProposalStatus, User
from app.schemas.proposals import ProposalCreate, ProposalDetail, ProposalOut, Reject
from app.security.permissions import Permission
from app.security.rbac import require_permission
from app.services import proposals as service
from app.services import request_types as types_service
from app.zoho.tokens import ZohoTokenProvider, get_token_provider

router = APIRouter(tags=["admin: approvals"])

DbSession = Annotated[Session, Depends(get_session)]
Proposer = Annotated[User, Depends(require_permission(Permission.SETTINGS_PROPOSE))]
Reviewer = Annotated[User, Depends(require_permission(Permission.SETTINGS_APPROVE))]
Viewer = Annotated[User, Depends(require_permission(Permission.SETTINGS_VIEW))]
Tokens = Annotated[ZohoTokenProvider, Depends(get_token_provider)]


@router.post("/proposals", response_model=ProposalOut, status_code=status.HTTP_201_CREATED)
def propose(
    body: ProposalCreate, actor: Proposer, session: DbSession, tokens: Tokens
) -> ProposalOut:
    service.precheck(body)
    # Proposing a publish checks the draft against Zoho now, with the proposer's own token.
    fields = (
        types_service.get_lead_fields(session, user=actor, provider=tokens, refresh=True)
        if body.action == "publish"
        else None
    )
    return service.create_proposal(session, actor=actor, data=body, zoho_fields=fields)


@router.get("/proposals", response_model=list[ProposalOut])
def list_proposals(
    viewer: Viewer, session: DbSession, status: ProposalStatus | None = None
) -> list[ProposalOut]:
    return service.list_proposals(session, viewer=viewer, status=status)


@router.get("/proposals/{proposal_id}", response_model=ProposalDetail)
def get_proposal(proposal_id: uuid.UUID, viewer: Viewer, session: DbSession) -> ProposalDetail:
    return service.get_proposal(session, viewer=viewer, proposal_id=proposal_id)


@router.post("/proposals/{proposal_id}/approve", response_model=ProposalOut)
def approve(
    proposal_id: uuid.UUID, actor: Reviewer, session: DbSession, tokens: Tokens
) -> ProposalOut:
    # Approving a publish checks Zoho again, with the approver's own token.
    fields = (
        types_service.get_lead_fields(session, user=actor, provider=tokens, refresh=True)
        if service.needs_zoho(session, proposal_id)
        else None
    )
    return service.approve(session, actor=actor, proposal_id=proposal_id, zoho_fields=fields)


@router.post("/proposals/{proposal_id}/reject", response_model=ProposalOut)
def reject(
    proposal_id: uuid.UUID, body: Reject, actor: Reviewer, session: DbSession
) -> ProposalOut:
    return service.reject(session, actor=actor, proposal_id=proposal_id, reason=body.reason)


@router.post("/proposals/{proposal_id}/withdraw", response_model=ProposalOut)
def withdraw(proposal_id: uuid.UUID, actor: Proposer, session: DbSession) -> ProposalOut:
    return service.withdraw(session, actor=actor, proposal_id=proposal_id)
