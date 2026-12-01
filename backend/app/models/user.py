"""The `users` table (docs/03-data-model.md, ADR-0002 and ADR-0006)."""

import uuid
from datetime import UTC, datetime
from enum import StrEnum

from sqlalchemy import DateTime, Enum, ForeignKey, String, Uuid
from sqlalchemy.orm import Mapped, mapped_column

from app.models.base import Base


class Role(StrEnum):
    AGENT = "agent"
    TEAM_LEAD = "team_lead"
    ADMIN = "admin"


class UserStatus(StrEnum):
    PENDING = "pending"  # signed in, waiting for an admin to confirm a role
    ACTIVE = "active"
    DEACTIVATED = "deactivated"  # shown as "Disabled" in the app


def _enum_column(enum_type: type[StrEnum], name: str) -> Enum:
    # Stored as text with a CHECK constraint. That is easy to extend in a migration, unlike a
    # native PostgreSQL enum, and it works the same on SQLite for unit tests.
    return Enum(
        enum_type,
        name=name,
        native_enum=False,
        create_constraint=True,
        length=20,
        values_callable=lambda members: [member.value for member in members],
    )


def _now() -> datetime:
    return datetime.now(UTC)


class User(Base):
    __tablename__ = "users"

    id: Mapped[uuid.UUID] = mapped_column(Uuid, primary_key=True, default=uuid.uuid4)
    zoho_user_id: Mapped[str] = mapped_column(String, unique=True)
    email: Mapped[str] = mapped_column(String, index=True)
    full_name: Mapped[str] = mapped_column(String)
    zoho_profile_name: Mapped[str | None] = mapped_column(String)
    suggested_role: Mapped[Role | None] = mapped_column(_enum_column(Role, "user_suggested_role"))
    # Set by an admin. None until the user is approved. The server reads this on every request.
    role: Mapped[Role | None] = mapped_column(_enum_column(Role, "user_role"))
    status: Mapped[UserStatus] = mapped_column(
        _enum_column(UserStatus, "user_status"), default=UserStatus.PENDING
    )
    approved_by: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("users.id"))
    approved_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_now)
    last_login_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
