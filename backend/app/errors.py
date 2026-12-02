"""One error shape for the whole API (docs/04-api.md):

{ "error": { "code": "...", "message": "...", "details": {} } }
"""

import logging
from typing import Any, cast

from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
from starlette.exceptions import HTTPException as StarletteHTTPException

from app.request_context import HEADER as REQUEST_ID_HEADER

logger = logging.getLogger(__name__)


class AppError(Exception):
    """Raise this from services and dependencies. The handler below turns it into the JSON shape."""

    def __init__(
        self,
        status_code: int,
        code: str,
        message: str,
        details: dict[str, Any] | None = None,
    ) -> None:
        super().__init__(message)
        self.status_code = status_code
        self.code = code
        self.message = message
        self.details = details or {}


def _body(code: str, message: str, details: dict[str, Any] | None = None) -> dict[str, Any]:
    return {"error": {"code": code, "message": message, "details": details or {}}}


async def _app_error(_: Request, exc: Exception) -> JSONResponse:
    exc = cast(AppError, exc)
    return JSONResponse(_body(exc.code, exc.message, exc.details), status_code=exc.status_code)


async def _http_error(_: Request, exc: Exception) -> JSONResponse:
    exc = cast(StarletteHTTPException, exc)
    code = {404: "not_found", 405: "method_not_allowed"}.get(exc.status_code, "http_error")
    return JSONResponse(
        _body(code, str(exc.detail)), status_code=exc.status_code, headers=exc.headers
    )


async def _validation_error(_: Request, exc: Exception) -> JSONResponse:
    exc = cast(RequestValidationError, exc)
    # Only where and why a field failed. The value is left out, so nothing sensitive is echoed.
    fields = [
        {"field": ".".join(str(part) for part in err["loc"]), "message": err["msg"]}
        for err in exc.errors()
    ]
    return JSONResponse(
        _body("validation_failed", "Some values are not valid.", {"fields": fields}),
        status_code=400,
    )


async def _unexpected_error(request: Request, exc: Exception) -> JSONResponse:
    # Details stay in the server log. The caller gets a plain message in the usual shape, plus the
    # request ID so support can find the log lines. (This runs outside the correlation middleware,
    # so the ID is read from request.state, where the middleware stored it.)
    logger.error("Unhandled error", exc_info=exc)
    headers = {}
    request_id = getattr(request.state, "request_id", None)
    if request_id:
        headers[REQUEST_ID_HEADER] = request_id
    return JSONResponse(
        _body("internal_error", "Something went wrong on our side. Please try again."),
        status_code=500,
        headers=headers,
    )


def register_error_handlers(app: FastAPI) -> None:
    app.add_exception_handler(Exception, _unexpected_error)
    app.add_exception_handler(AppError, _app_error)
    app.add_exception_handler(StarletteHTTPException, _http_error)
    app.add_exception_handler(RequestValidationError, _validation_error)
