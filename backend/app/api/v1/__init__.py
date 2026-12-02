"""Version 1 of the HTTP API. Each feature area adds its router here."""

from fastapi import APIRouter

from app.api.v1 import admin, health, me

router = APIRouter()
router.include_router(health.router)
router.include_router(me.router)
router.include_router(admin.router)
