"""User management rules for Settings (PRD E1, ADR-0006).

Every rule here is enforced on the server. The frontend only mirrors them to save a round trip.
"""

import uuid
from datetime import UTC, datetime
from typing import Any

from sqlalchemy import Select, case, func, or_, select
from sqlalchemy.orm import Session

from app.errors import AppError
from app.models import Role, User, UserStatus
from app.services.audit import record_audit


def _like_pattern(text: str) -> str:
    escaped = text.replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_")
    return f"%{escaped}%"


def _filtered(
    query: Select[Any], *, q: str | None, status: UserStatus | None, role: Role | None
) -> Select[Any]:
    if status is not None:
        query = query.where(User.status == status)
    if role is not None:
        query = query.where(User.role == role)
    needle = (q or "").strip().lower()
    if needle:
        pattern = _like_pattern(needle)
        # Like the reference filter box: match the email, the name, the role or the status.
        roles = [r for r in Role if needle in r.value]
        statuses = [s for s in UserStatus if needle in s.value]
        conditions = [
            func.lower(User.email).like(pattern, escape="\\"),
            func.lower(User.full_name).like(pattern, escape="\\"),
        ]
        if roles:
            conditions.append(User.role.in_(roles))
        if statuses:
            conditions.append(User.status.in_(statuses))
        query = query.where(or_(*conditions))
    return query


def list_users(
    session: Session,
    *,
    q: str | None,
    status: UserStatus | None,
    role: Role | None,
    page: int,
    page_size: int,
) -> tuple[list[User], int]:
    base = _filtered(select(User), q=q, status=status, role=role)
    total = session.scalar(select(func.count()).select_from(base.subquery())) or 0
    rows = session.scalars(
        base.order_by(case((User.status == UserStatus.PENDING, 0), else_=1), User.email)
        .offset((page - 1) * page_size)
        .limit(page_size)
    ).all()
    return list(rows), total


def count_by_role(session: Session) -> dict[Role, int]:
    """Users per role. Disabled users and users still waiting for a role are not counted."""
    rows = session.execute(
        select(User.role, func.count())
        .where(User.status == UserStatus.ACTIVE, User.role.is_not(None))
        .group_by(User.role)
    ).all()
    return {role: count for role, count in rows if role is not None}


def _snapshot(user: User) -> dict[str, str | None]:
    return {
        "role": user.role.value if user.role else None,
        "status": user.status.value,
    }


def _lock_active_admins(session: Session) -> int:
    """Lock every active admin row until the transaction ends, and return how many there are.

    Two admins changing each other at the same moment therefore run one after the other, so the
    "last active admin" check below can't be fooled by a race. The admins are always locked first,
    in id order, and the target second, so concurrent requests can't wait on each other in a circle.
    (SQLite ignores the lock.)
    """
    admins = session.scalars(
        select(User)
        .where(User.role == Role.ADMIN, User.status == UserStatus.ACTIVE)
        .order_by(User.id)  # every request locks in the same order, so two can't deadlock
        .with_for_update()
    ).all()
    return len(admins)


def update_user(
    session: Session,
    *,
    actor: User,
    user_id: uuid.UUID,
    new_role: Role | None,
    new_status: UserStatus | None,
) -> User:
    """Approve, change the role of, enable or disable a user. One transaction, one audit row."""
    if user_id == actor.id:
        raise AppError(403, "cannot_change_self", "You can't change your own role or status.")

    active_admins = _lock_active_admins(session)
    target = session.scalar(select(User).where(User.id == user_id).with_for_update())
    if target is None:
        raise AppError(404, "not_found", "That user doesn't exist.")
    before = _snapshot(target)

    if target.status is UserStatus.PENDING:
        # Approving needs a role and "active", together, so nobody is approved by accident.
        if new_status is not UserStatus.ACTIVE or new_role is None:
            raise AppError(
                400,
                "approval_requires_role",
                "Pick a role to approve this user.",
                {"field": "role"},
            )
        target.role = new_role
        target.status = UserStatus.ACTIVE
        target.approved_by = actor.id
        target.approved_at = datetime.now(UTC)
        action = "user.approved"
    else:
        was_active_admin = target.role is Role.ADMIN and target.status is UserStatus.ACTIVE
        role_changes = new_role is not None and new_role is not target.role
        disables = new_status is UserStatus.DEACTIVATED and target.status is UserStatus.ACTIVE
        enables = new_status is UserStatus.ACTIVE and target.status is UserStatus.DEACTIVATED
        if role_changes and target.status is not UserStatus.ACTIVE and not enables:
            raise AppError(409, "user_not_active", "Enable this user before changing their role.")
        if was_active_admin and (disables or (role_changes and new_role is not Role.ADMIN)):
            if active_admins <= 1:
                raise AppError(409, "last_admin", "There must always be at least one active admin.")
        action = "user.updated"
        if role_changes and new_role is not None:
            target.role = new_role
            action = "user.role_changed"
        if disables:
            target.status = UserStatus.DEACTIVATED
            action = "user.deactivated"
        elif new_status is UserStatus.ACTIVE and target.status is UserStatus.DEACTIVATED:
            target.status = UserStatus.ACTIVE
            action = "user.reactivated"

    after = _snapshot(target)
    if after != before:
        record_audit(
            session,
            actor_user_id=actor.id,
            action=action,
            entity_type="user",
            entity_id=str(target.id),
            before=before,
            after=after,
        )
    session.commit()
    return target
