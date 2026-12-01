"""The `invites` table (docs/03-data-model.md, ADR-0006)."""

import uuid
from datetime import UTC, datetime
from enum import StrEnum

from sqlalchemy import DateTime, ForeignKey, Index, String, Uuid, text
from sqlalchemy.orm import Mapped, mapped_column

from app.models.base import Base
from app.models.user import Role, enum_column


class InviteStatus(StrEnum):
    PENDING = "pending"
    USED = "used"
    EXPIRED = "expired"
    REVOKED = "revoked"


def _now() -> datetime:
    return datetime.now(UTC)


class Invite(Base):
    __tablename__ = "invites"
    __table_args__ = (
        # At most one pending invite per email. The service checks first and gives a friendly
        # message. This index is the safety net if two requests race.
        Index(
            "uq_invites_pending_email",
            "email",
            unique=True,
            postgresql_where=text("status = 'pending'"),
            sqlite_where=text("status = 'pending'"),
        ),
    )

    id: Mapped[uuid.UUID] = mapped_column(Uuid, primary_key=True, default=uuid.uuid4)
    email: Mapped[str] = mapped_column(String)  # always stored lower-case
    role: Mapped[Role] = mapped_column(enum_column(Role, "invite_role"))
    status: Mapped[InviteStatus] = mapped_column(
        enum_column(InviteStatus, "invite_status"), default=InviteStatus.PENDING
    )
    invited_by: Mapped[uuid.UUID] = mapped_column(ForeignKey("users.id"))
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_now)
    expires_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    used_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
