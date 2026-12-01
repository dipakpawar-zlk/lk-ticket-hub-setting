"""Settings (admin) endpoints under /api/v1/admin.

Every route declares the permission it needs (docs/04-api.md, ADR-0006), and every change must
carry the CSRF header (security/csrf.py).
"""

from fastapi import APIRouter, Depends

from app.api.v1.admin import invites, proposals, request_types, roles, settings, users
from app.security.csrf import require_write_header

router = APIRouter(prefix="/admin", dependencies=[Depends(require_write_header)])
router.include_router(users.router)
router.include_router(invites.router)
router.include_router(roles.router)
router.include_router(settings.router)
router.include_router(request_types.router)
router.include_router(proposals.router)
