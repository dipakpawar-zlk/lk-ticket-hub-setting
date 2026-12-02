"""Invites (PRD E6, ADR-0006): an admin pre-assigns a role to an email address.

The app does not send email in Phase 1. When the person first signs in with Zoho using that email
they get the role and become active (applied by the sign-in code, built last).
"""

import uuid
from datetime import UTC, datetime, timedelta
from typing import Any

from sqlalchemy import Select, func, select, update
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.errors import AppError
from app.models import Invite, InviteStatus, Role, User
from app.services.audit import record_audit

INVITE_LIFETIME = timedelta(days=7)  # [A] an assumption in the PRD


def as_utc(moment: datetime) -> datetime:
    # SQLite hands back naive datetimes. PostgreSQL returns aware ones.
    return moment if moment.tzinfo else moment.replace(tzinfo=UTC)


def expire_old_invites(session: Session) -> None:
    """Mark pending invites past their date as expired, so lists and duplicate checks are right."""
    session.execute(
        update(Invite)
        .where(Invite.status == InviteStatus.PENDING, Invite.expires_at < datetime.now(UTC))
        .values(status=InviteStatus.EXPIRED)
        # Compare in the database only. Python-side matching of objects already in the session
        # breaks on SQLite, which returns naive datetimes next to our aware ones.
        .execution_options(synchronize_session=False)
    )


def list_invites(
    session: Session, *, q: str | None, status: InviteStatus | None, page: int, page_size: int
) -> tuple[list[Invite], int]:
    expire_old_invites(session)
    session.commit()
    base: Select[Any] = select(Invite)
    if status is not None:
        base = base.where(Invite.status == status)
    needle = (q or "").strip().lower()
    if needle:
        escaped = needle.replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_")
        base = base.where(func.lower(Invite.email).like(f"%{escaped}%", escape="\\"))
    total = session.scalar(select(func.count()).select_from(base.subquery())) or 0
    rows = session.scalars(
        base.order_by(Invite.created_at.desc(), Invite.email)
        .offset((page - 1) * page_size)
        .limit(page_size)
    ).all()
    return list(rows), total


def create_invite(session: Session, *, actor: User, email: str, role: Role) -> Invite:
    address = email.strip().lower()
    expire_old_invites(session)
    taken = session.scalar(select(User.id).where(func.lower(User.email) == address).limit(1))
    pending = session.scalar(
        select(Invite.id).where(Invite.email == address, Invite.status == InviteStatus.PENDING)
    )
    if taken is not None or pending is not None:
        raise AppError(
            409,
            "email_in_use",
            "This email already has a user or a pending invite.",
            {"field": "email"},
        )
    now = datetime.now(UTC)
    invite = Invite(
        email=address,
        role=role,
        status=InviteStatus.PENDING,
        invited_by=actor.id,
        created_at=now,
        expires_at=now + INVITE_LIFETIME,
    )
    session.add(invite)
    try:
        session.flush()  # surfaces the unique-index race before we write the audit row
    except IntegrityError:
        session.rollback()
        raise AppError(
            409,
            "email_in_use",
            "This email already has a user or a pending invite.",
            {"field": "email"},
        ) from None
    record_audit(
        session,
        actor_user_id=actor.id,
        action="invite.created",
        entity_type="invite",
        entity_id=str(invite.id),
        after={"role": role.value, "status": InviteStatus.PENDING.value},
    )
    session.commit()
    return invite


def revoke_invite(session: Session, *, actor: User, invite_id: uuid.UUID) -> Invite:
    expire_old_invites(session)
    invite = session.scalar(select(Invite).where(Invite.id == invite_id).with_for_update())
    if invite is None:
        raise AppError(404, "not_found", "That invite doesn't exist.")
    if invite.status is not InviteStatus.PENDING:
        raise AppError(409, "invite_not_pending", "Only a pending invite can be revoked.")
    invite.status = InviteStatus.REVOKED
    record_audit(
        session,
        actor_user_id=actor.id,
        action="invite.revoked",
        entity_type="invite",
        entity_id=str(invite.id),
        before={"status": InviteStatus.PENDING.value},
        after={"status": InviteStatus.REVOKED.value},
    )
    session.commit()
    return invite
