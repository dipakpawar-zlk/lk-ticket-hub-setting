"""Application settings, read from environment variables (and a .env file in development).

Every environment-specific value lives here, never hard-coded elsewhere.
Field names map to upper-case env vars: `zoho_mode` <- ZOHO_MODE.
"""

from enum import StrEnum
from functools import lru_cache
from typing import Self

from pydantic import SecretStr, model_validator
from pydantic_settings import BaseSettings, SettingsConfigDict

# The owner keeps the private Zoho credentials in this file, OUTSIDE the repository. The loader
# only names the path: pydantic-settings reads it when the backend starts, if it exists, and the
# values go straight into SecretStr fields. Nothing here (or in a test) opens it.
PRIVATE_SECRETS_FILE = r"C:\LK-Private-Secrets\lk-ticket-hub\secrets.env"


class AppEnv(StrEnum):
    DEVELOPMENT = "development"
    TEST = "test"
    STAGING = "staging"
    PRODUCTION = "production"


class ZohoMode(StrEnum):
    FAKE = "fake"  # local fake-zoho service (dev, CI, E2E)
    SANDBOX = "sandbox"  # Zoho sandbox org (staging, UAT)
    PRODUCTION = "production"  # real Zoho; only allowed when APP_ENV=production


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        # Repo-root .env (used by docker compose) or a backend/.env for local runs.
        # Later files win. Real environment variables win over all of them.
        env_file=("../.env", ".env", PRIVATE_SECRETS_FILE),
        env_file_encoding="utf-8",
        extra="ignore",
    )

    app_env: AppEnv = AppEnv.DEVELOPMENT
    log_level: str = "INFO"

    database_url: str = "postgresql+psycopg://lk:lk@localhost:5432/lk_ticket_hub"

    zoho_mode: ZohoMode = ZohoMode.FAKE
    zoho_accounts_url: str = "http://localhost:8001"
    zoho_api_url: str = "http://localhost:8001"
    zoho_client_id: str = ""
    zoho_client_secret: SecretStr = SecretStr("")
    # Long-lived. Only used to get short-lived access tokens (ADR-0007). Never logged or sent
    # except Zoho's token endpoint.
    zoho_refresh_token: SecretStr = SecretStr("")
    # The CRM API base Zoho gave with the token (for example https://www.zohoapis.in).
    # When empty, ZOHO_API_URL is used.
    zoho_api_domain: str = ""

    # Encrypts users' Zoho refresh tokens at rest (ADR-0002). Required from slice S1.
    token_encryption_key: SecretStr = SecretStr("")

    @property
    def zoho_api_base(self) -> str:
        """Where CRM API calls go: ZOHO_API_DOMAIN if set, otherwise ZOHO_API_URL."""
        return (self.zoho_api_domain or self.zoho_api_url).rstrip("/")

    def zoho_missing_for_refresh(self) -> list[str]:
        """The NAMES (never the values) of the settings still needed to refresh a Zoho token."""
        missing = []
        if not self.zoho_client_id:
            missing.append("ZOHO_CLIENT_ID")
        if not self.zoho_client_secret.get_secret_value():
            missing.append("ZOHO_CLIENT_SECRET")
        if not self.zoho_refresh_token.get_secret_value():
            missing.append("ZOHO_REFRESH_TOKEN")
        return missing

    @model_validator(mode="after")
    def _forbid_production_zoho_outside_production(self) -> Self:
        """Safety guard from ADR-0003: dev and test runs must never touch real Zoho."""
        if self.zoho_mode is ZohoMode.PRODUCTION and self.app_env is not AppEnv.PRODUCTION:
            raise ValueError(
                "ZOHO_MODE=production is only allowed when APP_ENV=production. "
                "Use ZOHO_MODE=fake (local) or ZOHO_MODE=sandbox (staging). See ADR-0003."
            )
        return self


@lru_cache
def get_settings() -> Settings:
    """Load settings once per process. Tests call `get_settings.cache_clear()` to reload."""
    return Settings()
