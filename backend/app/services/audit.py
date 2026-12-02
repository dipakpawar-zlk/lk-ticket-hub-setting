"""Audit log writer (PRD D1). Every administrative change calls `record_audit`.

The row is added to the caller's session and NOT committed here, so it is saved in the same
transaction as the change it describes: both are saved, or neither is.

Keep `before` and `after` to the values that changed (ids, roles, statuses, settings). Never put
customer data or tokens in them (CLAUDE.md Security).
"""

import uuid
from typing import Any

from sqlalchemy.orm import Session

from app.models.audit_log import AuditLog
from app.request_context import current_correlation_id


def record_audit(
    session: Session,
    *,
    actor_user_id: uuid.UUID | None,
    action: str,
    entity_type: str,
    entity_id: str,
    before: dict[str, Any] | None = None,
    after: dict[str, Any] | None = None,
) -> AuditLog:
    entry = AuditLog(
        actor_user_id=actor_user_id,
        action=action,
        entity_type=entity_type,
        entity_id=entity_id,
        before=before,
        after=after,
        correlation_id=current_correlation_id(),
    )
    session.add(entry)
    return entry
