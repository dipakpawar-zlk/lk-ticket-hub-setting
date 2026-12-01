"""CSRF check for changes (ADR-0002 section 6, docs/04-api.md conventions).

Requests that change data must send `X-Requested-With: lk-ticket-hub`. A web page on another site
cannot add a custom header to a form post, so this blocks cross-site form attacks. The browser
client (frontend/src/api/client.ts) sends it on every call.
"""

from fastapi import Request

from app.errors import AppError

HEADER = "X-Requested-With"
VALUE = "lk-ticket-hub"
_SAFE_METHODS = {"GET", "HEAD", "OPTIONS"}


def require_write_header(request: Request) -> None:
    if request.method not in _SAFE_METHODS and request.headers.get(HEADER) != VALUE:
        raise AppError(
            403,
            "csrf_header_missing",
            "This request is missing a required header. Reload the page and try again.",
        )
