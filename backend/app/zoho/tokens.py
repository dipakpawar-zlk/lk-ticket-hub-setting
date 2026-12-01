"""The Zoho token provider interface (ADR-0002, ADR-0003, CLAUDE.md Zoho rules).

Zoho calls run with the signed-in user's OWN OAuth token, never a shared one. How a user's token is
found and refreshed is part of sign-in, which is built last. Until then the default provider has no
token and says so. Tests give a provider that returns a fixed test token for the fake Zoho.

Do NOT add a shared, service or hard-coded token here without a new ADR.
"""

from typing import Protocol

from app.errors import AppError
from app.models import User


class ZohoTokenProvider(Protocol):
    def access_token_for(self, user: User) -> str:
        """A valid Zoho access token for this user. Raises AppError if there isn't one."""
        ...


class UnavailableTokenProvider:
    """Used until sign-in exists: there is no user token to use, so Zoho can't be called."""

    def access_token_for(self, user: User) -> str:
        raise AppError(
            503,
            "zoho_not_connected",
            "Your Zoho connection isn't available yet, so Zoho can't be checked right now.",
        )


def get_token_provider() -> ZohoTokenProvider:
    """FastAPI dependency. Sign-in replaces this with the real provider."""
    return UnavailableTokenProvider()
