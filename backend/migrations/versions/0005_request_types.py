"""Request types, versions and the Zoho field cache, with the built-in types (Settings slice 4).

Revision ID: 0005_request_types
Revises: 0004_settings
Create Date: 2026-12-04

The built-in types (ADR-0004 section 4) are ordinary types with `is_builtin = true`:
- Address change and Evidence upload are published as version 1 and active.
- Do Not Contact is a DRAFT only, with no Lead Status value, so an admin must choose the value
  (the owner picks the DNC value) before it can be published.
"""

import uuid
from collections.abc import Sequence
from datetime import UTC, datetime

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

revision: str = "0005_request_types"
down_revision: str | None = "0004_settings"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

JSON = sa.JSON(none_as_null=True).with_variant(postgresql.JSONB(none_as_null=True), "postgresql")


def _text(key: str, label: str, required: bool = True) -> dict[str, object]:
    return {
        "key": key,
        "label": label,
        "input": "text",
        "required": required,
        "help": "",
        "options": [],
        "accept": [],
        "max_mb": 25,
        "multiple": False,
    }


ADDRESS = {
    "fields": [
        _text("street", "Street"),
        _text("city", "City"),
        _text("state", "State"),
        _text("zip", "Zip code"),
    ],
    "actions": [
        {"kind": "update_field", "from": "street", "zoho_field": "Street"},
        {"kind": "update_field", "from": "city", "zoho_field": "City"},
        {"kind": "update_field", "from": "state", "zoho_field": "State"},
        {"kind": "update_field", "from": "zip", "zoho_field": "Zip_Code"},
    ],
}
EVIDENCE = {
    "fields": [
        {
            "key": "proof",
            "label": "Evidence",
            "input": "file",
            "required": True,
            "help": "",
            "options": [],
            "accept": ["pdf", "jpg", "png"],
            "max_mb": 25,
            "multiple": True,
        }
    ],
    "actions": [{"kind": "attach_files", "from": "proof"}],
}
DNC_DRAFT = {
    "fields": [],
    "actions": [{"kind": "set_value", "zoho_field": "Lead_Status", "value": ""}],
}


def upgrade() -> None:
    op.create_table(
        "request_types",
        sa.Column("id", sa.Uuid(), primary_key=True),
        sa.Column("key", sa.String(), nullable=False, unique=True),
        sa.Column("name", sa.String(), nullable=False),
        sa.Column("description", sa.Text(), nullable=False),
        sa.Column("is_builtin", sa.Boolean(), nullable=False),
        sa.Column("is_active", sa.Boolean(), nullable=False),
        sa.Column("current_version_id", sa.Uuid(), nullable=True),
        sa.Column("draft_definition", JSON, nullable=True),
    )
    op.create_table(
        "request_type_versions",
        sa.Column("id", sa.Uuid(), primary_key=True),
        sa.Column("request_type_id", sa.Uuid(), sa.ForeignKey("request_types.id"), nullable=False),
        sa.Column("version", sa.Integer(), nullable=False),
        sa.Column("definition", JSON, nullable=False),
        sa.Column("published_by", sa.Uuid(), sa.ForeignKey("users.id"), nullable=True),
        sa.Column("published_at", sa.DateTime(timezone=True), nullable=False),
        sa.UniqueConstraint("request_type_id", "version"),
    )
    op.create_index(
        "ix_request_type_versions_request_type_id", "request_type_versions", ["request_type_id"]
    )
    op.create_table(
        "zoho_field_cache",
        sa.Column("module", sa.String(), primary_key=True),
        sa.Column("payload", JSON, nullable=False),
        sa.Column("fetched_at", sa.DateTime(timezone=True), nullable=False),
    )

    types = sa.table(
        "request_types",
        sa.column("id", sa.Uuid()),
        sa.column("key", sa.String()),
        sa.column("name", sa.String()),
        sa.column("description", sa.Text()),
        sa.column("is_builtin", sa.Boolean()),
        sa.column("is_active", sa.Boolean()),
        sa.column("current_version_id", sa.Uuid()),
        sa.column("draft_definition", JSON),
    )
    versions = sa.table(
        "request_type_versions",
        sa.column("id", sa.Uuid()),
        sa.column("request_type_id", sa.Uuid()),
        sa.column("version", sa.Integer()),
        sa.column("definition", JSON),
        sa.column("published_by", sa.Uuid()),
        sa.column("published_at", sa.DateTime(timezone=True)),
    )
    now = datetime.now(UTC)
    for key, name, description, definition in (
        ("address_change", "Address change", "Customer moved; update the Lead address", ADDRESS),
        ("evidence_upload", "Evidence upload", "Customer sends documents", EVIDENCE),
    ):
        type_id, version_id = uuid.uuid4(), uuid.uuid4()
        op.bulk_insert(
            types,
            [
                {
                    "id": type_id,
                    "key": key,
                    "name": name,
                    "description": description,
                    "is_builtin": True,
                    "is_active": True,
                    "current_version_id": None,
                    "draft_definition": None,
                }
            ],
        )
        op.bulk_insert(
            versions,
            [
                {
                    "id": version_id,
                    "request_type_id": type_id,
                    "version": 1,
                    "definition": definition,
                    "published_by": None,
                    "published_at": now,
                }
            ],
        )
        op.execute(
            types.update().where(types.c.id == type_id).values(current_version_id=version_id)
        )
    op.bulk_insert(
        types,
        [
            {
                "id": uuid.uuid4(),
                "key": "do_not_contact",
                "name": "Do Not Contact",
                "description": "Customer asks not to be contacted",
                "is_builtin": True,
                "is_active": False,
                "current_version_id": None,
                "draft_definition": DNC_DRAFT,
            }
        ],
    )


def downgrade() -> None:
    op.drop_table("zoho_field_cache")
    op.drop_index("ix_request_type_versions_request_type_id", table_name="request_type_versions")
    op.drop_table("request_type_versions")
    op.drop_table("request_types")
