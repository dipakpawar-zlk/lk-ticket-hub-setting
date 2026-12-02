"""Shapes for the Settings change-approval endpoints (ADR-0006, PRD E5)."""

import uuid
from datetime import datetime
from typing import Annotated, Any, Literal

from pydantic import BaseModel, ConfigDict, StringConstraints

from app.models import ProposalEntity, ProposalStatus

ProposalAction = Literal["update", "create", "save_draft", "publish", "activate", "deactivate"]


class ProposalCreate(BaseModel):
    """What a Team Leader submits. The payload is checked against the action's own shape."""

    model_config = ConfigDict(extra="forbid")

    entity_type: ProposalEntity
    action: ProposalAction
    entity_id: uuid.UUID | None = None
    payload: dict[str, Any] = {}


class Person(BaseModel):
    id: uuid.UUID
    name: str


class ProposalOut(BaseModel):
    id: uuid.UUID
    entity_type: ProposalEntity
    entity_id: uuid.UUID | None
    action: str
    summary: str
    status: ProposalStatus
    proposed_by: Person
    proposed_at: datetime
    reviewed_by: Person | None
    reviewed_at: datetime | None
    review_note: str | None


class ProposalDetail(ProposalOut):
    #: What is being proposed.
    proposed: dict[str, Any]
    #: What is live now (for the comparison). None when the thing doesn't exist yet.
    current: dict[str, Any] | None
    #: True when the thing changed after this was proposed, so approving would be refused.
    stale: bool


class Reject(BaseModel):
    model_config = ConfigDict(extra="forbid")

    reason: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=500)]
