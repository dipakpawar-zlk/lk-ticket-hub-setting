"""A per-request correlation ID, so log lines and audit rows from one call can be tied together."""

import uuid
from collections.abc import Awaitable, Callable
from contextvars import ContextVar

from starlette.requests import Request
from starlette.responses import Response

HEADER = "X-Request-ID"

_correlation_id: ContextVar[str | None] = ContextVar("correlation_id", default=None)


def current_correlation_id() -> str | None:
    return _correlation_id.get()


def _safe_id(value: str) -> bool:
    # Accept the caller's ID only if it is short and plain, so it can't smuggle junk into logs.
    return 0 < len(value) <= 64 and value.isascii() and value.isprintable()


async def correlation_id_middleware(
    request: Request, call_next: Callable[[Request], Awaitable[Response]]
) -> Response:
    incoming = request.headers.get(HEADER, "")
    request_id = incoming if _safe_id(incoming) else str(uuid.uuid4())
    request.state.request_id = request_id  # lets the 500 handler add the header too
    token = _correlation_id.set(request_id)
    try:
        response = await call_next(request)
    finally:
        _correlation_id.reset(token)
    response.headers[HEADER] = request_id
    return response
