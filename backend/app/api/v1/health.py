"""GET /api/v1/health: is the API up, and can it reach the database?"""

from typing import Annotated, Literal

from fastapi import APIRouter, Depends, Response, status
from pydantic import BaseModel

from app.config import Settings, get_settings
from app.db import database_is_reachable

router = APIRouter(tags=["system"])


class HealthOut(BaseModel):
    status: Literal["ok", "degraded"]
    database: Literal["ok", "unavailable"]
    app_env: str
    zoho_mode: str


@router.get("/health", response_model=HealthOut)
def health(
    response: Response,
    settings: Annotated[Settings, Depends(get_settings)],
    db_ok: Annotated[bool, Depends(database_is_reachable)],
) -> HealthOut:
    if not db_ok:
        # 503 lets Docker and monitoring tools see that something is wrong.
        response.status_code = status.HTTP_503_SERVICE_UNAVAILABLE
    return HealthOut(
        status="ok" if db_ok else "degraded",
        database="ok" if db_ok else "unavailable",
        app_env=settings.app_env.value,
        zoho_mode=settings.zoho_mode.value,
    )
