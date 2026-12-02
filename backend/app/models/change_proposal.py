"""The `change_proposals` table: a Team Leader's proposed Settings change (ADR-0006)."""

import uuid
from datetime import UTC, datetime
from enum import StrEnum
from typing import Any

from sqlalchemy import DateTime, ForeignKey, String, Text, Uuid
from sqlalchemy.orm import Mapped, mapped_column

from app.models.base import Base, JSONType
from app.models.user import enum_column


class ProposalEntity(StrEnum):
    SETTINGS = "settings"
    REQUEST_TYPE = "request_type"


class ProposalStatus(StrEnum):
    PENDING = "pending"
    APPROVED = "approved"
    REJECTED = "rejected"
    WITHDRAWN = "withdrawn"


def _now() -> datetime:
    return datetime.now(UTC)


class ChangeProposal(Base):
    __tablename__ = "change_proposals"

    id: Mapped[uuid.UUID] = mapped_column(Uuid, primary_key=True, default=uuid.uuid4)
    entity_type: Mapped[ProposalEntity] = mapped_column(
        enum_column(ProposalEntity, "proposal_entity")
    )
    # The request type the change is about. None for settings and for "create a request type".
    entity_id: Mapped[uuid.UUID | None] = mapped_column(Uuid)
    action: Mapped[str] = mapped_column(String)
    payload: Mapped[Any] = mapped_column(JSONType, nullable=False)
    #: A fingerprint of what was changing when the proposal was made. Approving checks it.
    base_version: Mapped[str | None] = mapped_column(String)
    summary: Mapped[str] = mapped_column(String)
    status: Mapped[ProposalStatus] = mapped_column(
        enum_column(ProposalStatus, "proposal_status"), default=ProposalStatus.PENDING, index=True
    )
    proposed_by: Mapped[uuid.UUID] = mapped_column(ForeignKey("users.id"))
    proposed_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_now)
    reviewed_by: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("users.id"))
    reviewed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    review_note: Mapped[str | None] = mapped_column(Text)
