"""Request types, their immutable versions and the Zoho field cache (ADR-0004, data model)."""

import uuid
from datetime import UTC, datetime
from typing import Any

from sqlalchemy import (
    Boolean,
    DateTime,
    ForeignKey,
    Integer,
    String,
    Text,
    UniqueConstraint,
    Uuid,
)
from sqlalchemy.orm import Mapped, mapped_column

from app.models.base import Base, JSONType


def _now() -> datetime:
    return datetime.now(UTC)


class RequestType(Base):
    __tablename__ = "request_types"

    id: Mapped[uuid.UUID] = mapped_column(Uuid, primary_key=True, default=uuid.uuid4)
    key: Mapped[str] = mapped_column(String, unique=True)
    name: Mapped[str] = mapped_column(String)
    description: Mapped[str] = mapped_column(Text, default="")
    is_builtin: Mapped[bool] = mapped_column(Boolean, default=False)
    is_active: Mapped[bool] = mapped_column(Boolean, default=False)
    # The published version agents use. No database-level foreign key: it would make the two tables
    # point at each other. The service only ever sets it to a version of this same type.
    current_version_id: Mapped[uuid.UUID | None] = mapped_column(Uuid)
    # Work in progress in the admin editor. None when there is nothing unpublished.
    draft_definition: Mapped[dict[str, Any] | None] = mapped_column(JSONType)


class RequestTypeVersion(Base):
    """One published version. The definition is never changed after it is written."""

    __tablename__ = "request_type_versions"
    __table_args__ = (UniqueConstraint("request_type_id", "version"),)

    id: Mapped[uuid.UUID] = mapped_column(Uuid, primary_key=True, default=uuid.uuid4)
    request_type_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("request_types.id"), index=True)
    version: Mapped[int] = mapped_column(Integer)
    definition: Mapped[dict[str, Any]] = mapped_column(JSONType, nullable=False)
    published_by: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("users.id"))
    published_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_now)


class ZohoFieldCache(Base):
    """The last Lead field list read from Zoho, so the editor needn't call Zoho on every view."""

    __tablename__ = "zoho_field_cache"

    module: Mapped[str] = mapped_column(String, primary_key=True)
    payload: Mapped[Any] = mapped_column(JSONType, nullable=False)
    fetched_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_now)
