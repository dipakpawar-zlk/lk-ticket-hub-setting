"""Request and response shapes for the Settings (admin) endpoints and /me."""

import uuid
from datetime import datetime
from typing import Annotated, Literal

from pydantic import BaseModel, ConfigDict, StringConstraints, model_validator

from app.models import InviteStatus, Role, UserStatus

# A deliberately simple email check. The real proof of an address is the person signing in with it.
Email = Annotated[
    str,
    StringConstraints(strip_whitespace=True, max_length=254, pattern=r"^[^@\s]+@[^@\s]+\.[^@\s]+$"),
]


class MeOut(BaseModel):
    id: uuid.UUID
    name: str
    email: str
    role: Role | None
    role_label: str | None
    status: UserStatus
    permissions: list[str]


class UserOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    email: str
    name: str
    role: Role | None
    suggested_role: Role | None
    status: UserStatus
    is_me: bool


class UserUpdate(BaseModel):
    """Approve a pending user (role and status 'active'), change a role, or enable/disable."""

    model_config = ConfigDict(extra="forbid")

    role: Role | None = None
    status: Literal["active", "deactivated"] | None = None

    @model_validator(mode="after")
    def _something_to_change(self) -> "UserUpdate":
        if self.role is None and self.status is None:
            raise ValueError("Send a role, a status, or both.")
        return self


class InviteOut(BaseModel):
    id: uuid.UUID
    email: str
    role: Role
    status: InviteStatus
    created_at: datetime
    expires_at: datetime


class InviteCreate(BaseModel):
    model_config = ConfigDict(extra="forbid")

    email: Email
    role: Role


class RoleOut(BaseModel):
    key: Role
    label: str
    who: str
    responsibilities: list[str]
    permissions: list[str]
    user_count: int


class PermissionOut(BaseModel):
    code: str
    description: str
    allowed_roles: list[Role]


class RolesOut(BaseModel):
    roles: list[RoleOut]
    permissions: list[PermissionOut]
