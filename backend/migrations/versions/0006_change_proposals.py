"""Change proposals for the approval workflow (Settings slice 5, ADR-0006).

Revision ID: 0006_change_proposals
Revises: 0005_request_types
Create Date: 2026-12-05
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

revision: str = "0006_change_proposals"
down_revision: str | None = "0005_request_types"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def _enum(name: str, *values: str) -> sa.Enum:
    return sa.Enum(*values, name=name, native_enum=False, create_constraint=True, length=20)


def upgrade() -> None:
    op.create_table(
        "change_proposals",
        sa.Column("id", sa.Uuid(), primary_key=True),
        sa.Column(
            "entity_type", _enum("proposal_entity", "settings", "request_type"), nullable=False
        ),
        sa.Column("entity_id", sa.Uuid(), nullable=True),
        sa.Column("action", sa.String(), nullable=False),
        sa.Column(
            "payload",
            sa.JSON(none_as_null=True).with_variant(
                postgresql.JSONB(none_as_null=True), "postgresql"
            ),
            nullable=False,
        ),
        sa.Column("base_version", sa.String(), nullable=True),
        sa.Column("summary", sa.String(), nullable=False),
        sa.Column(
            "status",
            _enum("proposal_status", "pending", "approved", "rejected", "withdrawn"),
            nullable=False,
        ),
        sa.Column("proposed_by", sa.Uuid(), sa.ForeignKey("users.id"), nullable=False),
        sa.Column("proposed_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("reviewed_by", sa.Uuid(), sa.ForeignKey("users.id"), nullable=True),
        sa.Column("reviewed_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("review_note", sa.Text(), nullable=True),
    )
    op.create_index("ix_change_proposals_status", "change_proposals", ["status"])


def downgrade() -> None:
    op.drop_index("ix_change_proposals_status", table_name="change_proposals")
    op.drop_table("change_proposals")
