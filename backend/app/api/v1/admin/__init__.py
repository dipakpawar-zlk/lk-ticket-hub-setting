"""Settings (admin) endpoints under /api/v1/admin.

Every route declares the permission it needs (docs/04-api.md, ADR-0006), and every change must
carry the CSRF header (security/csrf.py).
"""

from fastapi import APIRouter, Depends

from app.api.v1.admin import invites, roles, users
from app.security.csrf import require_write_header

router = APIRouter(prefix="/admin", dependencies=[Depends(require_write_header)])
router.include_router(users.router)
router.include_router(invites.router)
router.include_router(roles.router)
