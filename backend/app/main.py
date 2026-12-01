"""FastAPI application entry point.

Run locally:  uv run uvicorn app.main:app --reload
API docs:     http://localhost:8000/api/docs
"""

import logging

from fastapi import FastAPI

from app.api.v1 import router as api_v1_router
from app.config import get_settings
from app.errors import register_error_handlers
from app.request_context import correlation_id_middleware


def create_app() -> FastAPI:
    # Loading settings here makes a bad configuration (e.g. production Zoho in dev)
    # stop the app at startup instead of failing later on some request.
    settings = get_settings()
    logging.basicConfig(
        level=settings.log_level,
        format="%(asctime)s %(levelname)s %(name)s %(message)s",
    )

    app = FastAPI(
        title="LK Ticket Hub API",
        version="0.1.0",
        docs_url="/api/docs",
        redoc_url=None,
        openapi_url="/api/openapi.json",
    )
    register_error_handlers(app)
    app.middleware("http")(correlation_id_middleware)
    app.include_router(api_v1_router, prefix="/api/v1")
    return app


app = create_app()
