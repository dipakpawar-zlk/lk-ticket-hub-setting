"""The Zoho token provider interface (ADR-0002, ADR-0003, ADR-0007, CLAUDE.md Zoho rules).

Zoho WRITES run with the signed-in user's OWN OAuth token. How a user's token is found is part of
sign-in, which is built last. Until then the only token available is the owner's configured
connection (ADR-0007), which may be used ONLY for read-only metadata (`purpose="read_metadata"`).
A provider must refuse any other purpose.

Do NOT add another shared, service or hard-coded token here without a new ADR.
"""

from typing import Literal, Protocol

from app.config import get_settings
from app.errors import AppError
from app.models import User

Purpose = Literal["read_metadata"]


class ZohoTokenProvider(Protocol):
    def access_token_for(self, user: User, *, purpose: Purpose) -> str:
        """A valid Zoho access token for this purpose. Raises AppError if there isn't one."""
        ...


class UnavailableTokenProvider:
    """Used when nothing is configured: there is no token, so Zoho can't be called."""

    def access_token_for(self, user: User, *, purpose: Purpose) -> str:
        names = get_settings().zoho_missing_for_refresh()
        detail = f" Missing: {', '.join(names)}." if names else ""
        raise AppError(
            503,
            "zoho_not_connected",
            f"Zoho isn't connected, so Zoho can't be checked right now.{detail}",
        )


def get_token_provider() -> ZohoTokenProvider:
    """FastAPI dependency. The configured connection when complete, otherwise 'unavailable'."""
    from app.zoho.oauth import get_refresh_token_provider

    if get_settings().zoho_missing_for_refresh():
        return UnavailableTokenProvider()
    return get_refresh_token_provider()
