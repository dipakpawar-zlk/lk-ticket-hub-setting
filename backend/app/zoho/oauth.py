"""Zoho OAuth: turn the configured refresh token into short-lived access tokens (ADR-0007).

- The client ID, secret and refresh token come from settings (the owner's private secrets file,
  loaded when the backend starts). They stay on the backend and never go to the browser.
- Access tokens live only in memory and are refreshed shortly before they expire.
- Nothing secret is ever put in a log line, an exception or an API answer. Zoho's own error text is
  not passed on either, because it can echo request details.
"""

import threading
import time
from functools import lru_cache
from typing import Any

import httpx

from app.config import Settings, get_settings
from app.errors import AppError
from app.models import User
from app.zoho.tokens import Purpose

REFRESH_MARGIN_SECONDS = 120  # refresh this long before the token really expires
DEFAULT_LIFETIME_SECONDS = 3600
_ALLOWED_PURPOSES = {"read_metadata"}


class RefreshTokenProvider:
    def __init__(self, settings: Settings) -> None:
        self._settings = settings
        self._lock = threading.Lock()
        self._token: str | None = None
        self._expires_at = 0.0

    def access_token_for(self, user: User, *, purpose: Purpose) -> str:
        if purpose not in _ALLOWED_PURPOSES:  # defence in depth: reads of metadata only
            raise AppError(
                403,
                "zoho_purpose_not_allowed",
                "The configured Zoho connection can't be used for this.",
            )
        with self._lock:
            if self._token is not None and time.monotonic() < self._expires_at:
                return self._token
            return self._refresh()

    def invalidate(self) -> None:
        """Forget the cached token, for example after Zoho said it is no longer valid."""
        with self._lock:
            self._token = None
            self._expires_at = 0.0

    def _refresh(self) -> str:
        settings = self._settings
        missing = settings.zoho_missing_for_refresh()
        if missing:
            raise AppError(
                503,
                "zoho_not_connected",
                f"Zoho isn't connected. Missing: {', '.join(missing)}.",
            )
        url = f"{settings.zoho_accounts_url.rstrip('/')}/oauth/v2/token"
        try:
            response = httpx.post(
                url,
                data={
                    "grant_type": "refresh_token",
                    "client_id": settings.zoho_client_id,
                    "client_secret": settings.zoho_client_secret.get_secret_value(),
                    "refresh_token": settings.zoho_refresh_token.get_secret_value(),
                },
                timeout=10.0,
            )
        except httpx.HTTPError:
            raise AppError(
                502, "zoho_unavailable", "Zoho can't be reached right now. Try again soon."
            ) from None
        body: Any = None
        try:
            body = response.json()
        except ValueError:
            pass
        token = body.get("access_token") if isinstance(body, dict) else None
        if response.status_code == 200 and isinstance(token, str) and token:
            lifetime = body.get("expires_in", DEFAULT_LIFETIME_SECONDS)
            seconds = (
                lifetime if isinstance(lifetime, int) and lifetime > 0 else DEFAULT_LIFETIME_SECONDS
            )
            self._token = token
            self._expires_at = time.monotonic() + max(seconds - REFRESH_MARGIN_SECONDS, 0)
            return token
        if response.status_code >= 500:
            raise AppError(502, "zoho_error", "Zoho answered with an error. Try again soon.")
        # Zoho often answers 200 with {"error": "invalid_client"} for bad credentials.
        raise AppError(
            502,
            "zoho_credentials_rejected",
            "Zoho rejected the saved connection. Ask an administrator to check the configuration.",
        )


@lru_cache
def get_refresh_token_provider() -> RefreshTokenProvider:
    """One provider per process, so the access token is shared and refreshed only when needed."""
    return RefreshTokenProvider(get_settings())
