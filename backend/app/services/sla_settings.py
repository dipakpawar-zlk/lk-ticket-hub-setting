"""Read and save the SLA, business hours, time zone and holidays (PRD E4).

Stored as four rows of the `settings` table (docs/03-data-model.md): `sla`, `business_hours`,
`timezone` and `holidays`. Until an admin saves, the defaults below are used. They are assumptions
[A] marked in the PRD (1 business day, Mon to Fri, 09:00 to 18:00).
"""

import hashlib
import json
from datetime import UTC, datetime
from typing import Any
from zoneinfo import available_timezones

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models import AppSetting, User
from app.schemas.sla import BusinessHours, SettingsIn, SettingsOut, Sla
from app.services.audit import record_audit

KEYS = ("sla", "business_hours", "timezone", "holidays")

DEFAULTS = SettingsIn(
    sla=Sla(value=1, unit="business_days"),
    business_hours=BusinessHours(
        days=["mon", "tue", "wed", "thu", "fri"], start="09:00", end="18:00"
    ),
    timezone="America/New_York",  # [A] the PRD marks the default time zone as an assumption
    holidays=[],
)


def _as_json(data: SettingsIn) -> dict[str, Any]:
    return data.model_dump(mode="json")


def fingerprint(data: SettingsIn) -> str:
    """A short hash of the values, to tell if the settings changed since a proposal was made."""
    canonical = json.dumps(_as_json(data), sort_keys=True, separators=(",", ":"))
    return hashlib.sha256(canonical.encode()).hexdigest()[:16]


def _load(session: Session) -> tuple[SettingsIn, datetime | None, bool]:
    rows = {row.key: row for row in session.scalars(select(AppSetting)).all()}
    if not rows:
        return DEFAULTS, None, True
    stored = {key: rows[key].value for key in KEYS if key in rows}
    merged = {**_as_json(DEFAULTS), **stored}
    # SQLite returns naive datetimes, so make every one aware before comparing.
    updated = max(
        row.updated_at if row.updated_at.tzinfo else row.updated_at.replace(tzinfo=UTC)
        for row in rows.values()
    )
    return SettingsIn.model_validate(merged), updated, False


def get_current(session: Session) -> SettingsIn:
    return _load(session)[0]


def to_out(session: Session) -> SettingsOut:
    data, updated_at, is_default = _load(session)
    return SettingsOut(
        sla=data.sla,
        business_hours=data.business_hours,
        timezone=data.timezone,
        holidays=sorted(data.holidays),
        is_default=is_default,
        updated_at=updated_at,
        version=fingerprint(data),
        time_zones=sorted(available_timezones()),
    )


def save_settings(
    session: Session,
    *,
    actor: User,
    data: SettingsIn,
    commit: bool = True,
    audit_extra: dict[str, Any] | None = None,
) -> SettingsOut:
    """Save the settings, with one audit row holding the before and after values.

    `commit=False` lets the approvals service apply a change inside its own transaction.
    """
    before = get_current(session)
    data = data.model_copy(update={"holidays": sorted(data.holidays)})
    now = datetime.now(UTC)
    values = _as_json(data)
    existing = {row.key: row for row in session.scalars(select(AppSetting)).all()}
    for key in KEYS:
        row = existing.get(key)
        if row is None:
            session.add(AppSetting(key=key, value=values[key], updated_by=actor.id, updated_at=now))
        elif row.value != values[key]:
            row.value = values[key]
            row.updated_by = actor.id
            row.updated_at = now
    if _as_json(before) != values:
        record_audit(
            session,
            actor_user_id=actor.id,
            action="settings.updated",
            entity_type="settings",
            entity_id="sla",
            before=_as_json(before),
            after=values | (audit_extra or {}),
        )
    if commit:
        session.commit()
    else:
        session.flush()
    return to_out(session)
