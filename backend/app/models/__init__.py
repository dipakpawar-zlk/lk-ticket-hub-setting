"""Database tables (SQLAlchemy models). Tables are added slice by slice; see docs/03-data-model.md.

Every model inherits from `Base`, so Alembic can discover all tables for migrations.
"""

from app.models.app_setting import AppSetting
from app.models.audit_log import AuditLog
from app.models.base import Base
from app.models.invite import Invite, InviteStatus
from app.models.request_type import RequestType, RequestTypeVersion, ZohoFieldCache
from app.models.user import Role, User, UserStatus

__all__ = [
    "AppSetting",
    "AuditLog",
    "Base",
    "Invite",
    "InviteStatus",
    "RequestType",
    "RequestTypeVersion",
    "Role",
    "User",
    "UserStatus",
    "ZohoFieldCache",
]
