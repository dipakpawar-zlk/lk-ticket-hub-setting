"""Request types: create, draft, check against Zoho, publish, activate (ADR-0004, PRD E2 and E3).

Publishing writes a NEW immutable version. Requests raised earlier keep the version they were
raised with. Every change writes an audit row in the same transaction.

`commit=False` lets the approvals service (slice 5) run these inside its own transaction.
"""

import hashlib
import json
import uuid
from datetime import UTC, date, datetime, timedelta
from typing import Any

from sqlalchemy import func, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.errors import AppError
from app.models import RequestType, RequestTypeVersion, User, ZohoFieldCache
from app.schemas.request_types import (
    Definition,
    DraftSave,
    LeadFieldOut,
    Problem,
    TypeCreate,
    TypeDetail,
    TypeSummary,
    ValidationOut,
    VersionOut,
)
from app.services.audit import record_audit
from app.zoho.fields import LEADS_MODULE, ZohoLeadField, fetch_lead_fields
from app.zoho.tokens import ZohoTokenProvider

CACHE_TTL = timedelta(minutes=10)

# Which Zoho field types accept the answer of each form input type.
COMPATIBLE: dict[str, set[str]] = {
    "text": {"text", "textarea", "email", "phone", "website", "picklist"},
    "textarea": {"textarea", "text"},
    "number": {"integer", "bigint", "double", "currency", "decimal", "text"},
    "date": {"date"},
    "select": {"picklist", "text"},
}
NUMBER_WHOLE = {"integer", "bigint"}
NUMBER_DECIMAL = {"double", "currency", "decimal"}


# --- Zoho Lead fields ------------------------------------------------------------------------


def _field_to_json(field: ZohoLeadField) -> dict[str, Any]:
    return {
        "api_name": field.api_name,
        "label": field.label,
        "type": field.type,
        "read_only": field.read_only,
        "picklist": list(field.picklist),
    }


def _field_from_json(item: dict[str, Any]) -> ZohoLeadField:
    return ZohoLeadField(
        api_name=item["api_name"],
        label=item["label"],
        type=item["type"],
        read_only=item["read_only"],
        picklist=tuple(item["picklist"]),
    )


def get_lead_fields(
    session: Session, *, user: User, provider: ZohoTokenProvider, refresh: bool = False
) -> list[ZohoLeadField]:
    """The Lead fields, from the cache when it is fresh. Zoho is asked with the user's own token."""
    cache = session.get(ZohoFieldCache, LEADS_MODULE)
    if cache is not None and not refresh:
        fetched = (
            cache.fetched_at if cache.fetched_at.tzinfo else cache.fetched_at.replace(tzinfo=UTC)
        )
        if datetime.now(UTC) - fetched < CACHE_TTL:
            return [_field_from_json(item) for item in cache.payload]
    fields = fetch_lead_fields(provider.access_token_for(user, purpose="read_metadata"))
    payload = [_field_to_json(f) for f in fields]
    if cache is None:
        session.add(
            ZohoFieldCache(module=LEADS_MODULE, payload=payload, fetched_at=datetime.now(UTC))
        )
    else:
        cache.payload = payload
        cache.fetched_at = datetime.now(UTC)
    session.commit()
    return fields


def lead_fields_out(fields: list[ZohoLeadField]) -> list[LeadFieldOut]:
    return [
        LeadFieldOut(
            api_name=f.api_name,
            label=f.label,
            type=f.type,
            read_only=f.read_only,
            picklist=list(f.picklist),
        )
        for f in sorted(fields, key=lambda f: f.label.lower())
    ]


# --- Checking a definition against Zoho (the publish rules, ADR-0004 section 3) -----------------


def _value_problem(field: ZohoLeadField, value: str) -> str | None:
    if field.picklist:
        return None if value in field.picklist else "That value isn't in the Zoho picklist."
    try:
        if field.type in NUMBER_WHOLE:
            int(value)
        elif field.type in NUMBER_DECIMAL:
            float(value)
        elif field.type == "date":
            date.fromisoformat(value)
        elif field.type == "boolean" and value not in ("true", "false"):
            return "Use true or false for this Zoho field."
    except ValueError:
        return f"That value doesn't fit this Zoho field ({field.type})."
    return None


def check_definition(definition: Definition, zoho_fields: list[ZohoLeadField]) -> list[Problem]:
    """Every problem that blocks publishing. An empty list means the definition can be published."""
    by_name = {f.api_name: f for f in zoho_fields}
    inputs = {f.key: f.input for f in definition.fields}
    problems: list[Problem] = []
    if not definition.actions:
        problems.append(Problem(code="no_actions", message="Add at least one action."))
    targets: set[str] = set()
    for index, action in enumerate(definition.actions):
        if action.kind == "attach_files":
            continue
        name = action.zoho_field
        found = by_name.get(name)

        def add(code: str, message: str, i: int = index, field: str = name) -> None:
            problems.append(Problem(code=code, message=message, action_index=i, zoho_field=field))

        if found is None:
            add("unknown_zoho_field", f"{name} isn't a Lead field in Zoho.")
            continue
        if found.read_only:
            add("read_only_field", f"{found.label} can't be written to in Zoho.")
        if name in targets:
            add("duplicate_target", f"More than one action writes to {found.label}.")
        targets.add(name)
        if action.kind == "set_value":
            if not action.value:
                add("empty_value", f"Choose the value to set for {found.label}.")
            elif (message := _value_problem(found, action.value)) is not None:
                add("invalid_value", f"{found.label}: {message}")
        else:
            input_type = inputs[action.from_]
            if found.type not in COMPATIBLE.get(input_type, set()):
                add(
                    "type_mismatch",
                    f"A {input_type} answer can't be written to {found.label} ({found.type}).",
                )
    return problems


# --- Reading ---------------------------------------------------------------------------------


def _row(session: Session, type_id: uuid.UUID, *, lock: bool = False) -> RequestType:
    query = select(RequestType).where(RequestType.id == type_id)
    row = session.scalar(query.with_for_update() if lock else query)
    if row is None:
        raise AppError(404, "not_found", "That request type doesn't exist.")
    return row


def get_row(session: Session, type_id: uuid.UUID) -> RequestType:
    return _row(session, type_id)


def key_exists(session: Session, key: str) -> bool:
    return session.scalar(select(RequestType.id).where(RequestType.key == key)) is not None


def _version(session: Session, row: RequestType) -> RequestTypeVersion | None:
    if row.current_version_id is None:
        return None
    return session.get(RequestTypeVersion, row.current_version_id)


def _describe(definition: dict[str, Any] | None) -> str:
    if not definition:
        return "Nothing yet"
    counts = {"update_field": 0, "set_value": 0, "attach_files": 0}
    for action in definition["actions"]:
        counts[action["kind"]] += 1
    parts = []
    if counts["update_field"]:
        parts.append(
            f"Update {counts['update_field']} Lead field{'s' * (counts['update_field'] != 1)}"
        )
    if counts["set_value"]:
        parts.append(f"Set {counts['set_value']} fixed value{'s' * (counts['set_value'] != 1)}")
    if counts["attach_files"]:
        parts.append("Attach files to Lead")
    return ", ".join(parts) or "Nothing yet"


def token_for(row: RequestType, *, state_only: bool = False) -> str:
    """A fingerprint of what an admin can edit, so later changes can be noticed.

    `state_only` covers just the on/off flag and the published version. Turning a type on or off
    does not depend on its draft, so an unrelated draft edit must not make that proposal stale.
    """
    parts: list[object] = [row.is_active, str(row.current_version_id)]
    if not state_only:
        parts += [row.name, row.description, row.draft_definition]
    canonical = json.dumps(parts, sort_keys=True, separators=(",", ":"))
    return hashlib.sha256(canonical.encode()).hexdigest()[:16]


def _summary(
    session: Session,
    row: RequestType,
    versions: dict[uuid.UUID, RequestTypeVersion] | None = None,
) -> TypeSummary:
    if versions is None:
        current = _version(session, row)
    else:
        current = versions.get(row.current_version_id) if row.current_version_id else None
    shown = current.definition if current is not None else row.draft_definition
    return TypeSummary(
        id=row.id,
        key=row.key,
        name=row.name,
        description=row.description,
        is_builtin=row.is_builtin,
        is_active=row.is_active,
        current_version=current.version if current is not None else None,
        has_draft=row.draft_definition is not None,
        field_count=len(shown["fields"]) if shown else 0,
        actions_summary=_describe(shown),
    )


def list_types(session: Session) -> list[TypeSummary]:
    rows = session.scalars(select(RequestType).order_by(RequestType.name)).all()
    ids = [row.current_version_id for row in rows if row.current_version_id is not None]
    versions = {
        v.id: v
        for v in session.scalars(
            select(RequestTypeVersion).where(RequestTypeVersion.id.in_(ids))
        ).all()
    }
    return [_summary(session, row, versions) for row in rows]


def get_detail(session: Session, type_id: uuid.UUID) -> TypeDetail:
    row = _row(session, type_id)
    current = _version(session, row)
    versions = session.scalars(
        select(RequestTypeVersion)
        .where(RequestTypeVersion.request_type_id == row.id)
        .order_by(RequestTypeVersion.version.desc())
    ).all()
    published_at = {}
    for v in versions:
        stamp = v.published_at
        published_at[v.version] = stamp if stamp.tzinfo else stamp.replace(tzinfo=UTC)
    return TypeDetail(
        **_summary(session, row).model_dump(),
        draft=row.draft_definition,
        current_definition=current.definition if current is not None else None,
        versions=[
            VersionOut(
                version=v.version,
                published_at=published_at[v.version],
                published_by=v.published_by,
                field_count=len(v.definition["fields"]),
                action_count=len(v.definition["actions"]),
            )
            for v in versions
        ],
        token=token_for(row),
    )


# --- Changing --------------------------------------------------------------------------------


def _finish(session: Session, commit: bool) -> None:
    if commit:
        session.commit()
    else:
        session.flush()


def create_type(
    session: Session, *, actor: User, data: TypeCreate, commit: bool = True
) -> TypeDetail:
    taken = session.scalar(select(RequestType.id).where(RequestType.key == data.key))
    if taken is not None:
        raise AppError(
            409, "key_in_use", "That key is already used by another type.", {"field": "key"}
        )
    row = RequestType(
        key=data.key,
        name=data.name,
        description=data.description,
        is_builtin=False,
        is_active=False,  # a new type stays off until it is published and then activated
        draft_definition=Definition(fields=[], actions=[]).as_json(),
    )
    session.add(row)
    try:
        session.flush()
    except IntegrityError:
        session.rollback()
        raise AppError(
            409, "key_in_use", "That key is already used by another type.", {"field": "key"}
        ) from None
    record_audit(
        session,
        actor_user_id=actor.id,
        action="request_type.created",
        entity_type="request_type",
        entity_id=str(row.id),
        after={"key": row.key, "name": row.name},
    )
    _finish(session, commit)
    return get_detail(session, row.id)


def save_draft(
    session: Session, *, actor: User, type_id: uuid.UUID, data: DraftSave, commit: bool = True
) -> TypeDetail:
    row = _row(session, type_id, lock=True)
    if data.token is not None and data.token != token_for(row):
        raise AppError(
            409,
            "draft_conflict",
            "Someone else changed this request type after you opened it. Reload to see it.",
        )
    before = {"name": row.name, "description": row.description, "draft": row.draft_definition}
    if data.name is not None:
        row.name = data.name
    if data.description is not None:
        row.description = data.description
    row.draft_definition = data.definition.as_json()
    after = {"name": row.name, "description": row.description, "draft": row.draft_definition}
    if after != before:
        record_audit(
            session,
            actor_user_id=actor.id,
            action="request_type.draft_saved",
            entity_type="request_type",
            entity_id=str(row.id),
            before=before,
            after=after,
        )
    _finish(session, commit)
    return get_detail(session, row.id)


def validate_draft(
    session: Session, *, type_id: uuid.UUID, zoho_fields: list[ZohoLeadField]
) -> ValidationOut:
    row = _row(session, type_id)
    if row.draft_definition is None:
        raise AppError(409, "no_draft", "There are no unpublished changes to check.")
    problems = check_definition(Definition.model_validate(row.draft_definition), zoho_fields)
    return ValidationOut(ok=not problems, problems=problems)


def publish(
    session: Session,
    *,
    actor: User,
    type_id: uuid.UUID,
    zoho_fields: list[ZohoLeadField],
    commit: bool = True,
    audit_extra: dict[str, Any] | None = None,
) -> TypeDetail:
    row = _row(session, type_id, lock=True)
    if row.draft_definition is None:
        raise AppError(409, "no_draft", "There are no unpublished changes to publish.")
    definition = Definition.model_validate(row.draft_definition)
    problems = check_definition(definition, zoho_fields)
    if problems:
        raise AppError(
            400,
            "publish_validation_failed",
            "This request type can't be published yet. Fix the problems and try again.",
            {"problems": [p.model_dump() for p in problems]},
        )
    last = session.scalar(
        select(func.max(RequestTypeVersion.version)).where(
            RequestTypeVersion.request_type_id == row.id
        )
    )
    version = RequestTypeVersion(
        id=uuid.uuid4(),
        request_type_id=row.id,
        version=(last or 0) + 1,
        definition=definition.as_json(),
        published_by=actor.id,
    )
    session.add(version)
    session.flush()
    before_version = last or None
    row.current_version_id = version.id
    row.draft_definition = None
    record_audit(
        session,
        actor_user_id=actor.id,
        action="request_type.published",
        entity_type="request_type",
        entity_id=str(row.id),
        before={"version": before_version},
        after={"version": version.version, "definition": version.definition} | (audit_extra or {}),
    )
    _finish(session, commit)
    return get_detail(session, row.id)


def set_active(
    session: Session,
    *,
    actor: User,
    type_id: uuid.UUID,
    active: bool,
    commit: bool = True,
) -> TypeDetail:
    row = _row(session, type_id, lock=True)
    if active and row.current_version_id is None:
        raise AppError(409, "not_published", "Publish this request type before turning it on.")
    if row.is_active != active:
        row.is_active = active
        record_audit(
            session,
            actor_user_id=actor.id,
            action="request_type.activated" if active else "request_type.deactivated",
            entity_type="request_type",
            entity_id=str(row.id),
            before={"is_active": not active},
            after={"is_active": active},
        )
    _finish(session, commit)
    return get_detail(session, row.id)
