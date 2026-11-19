"""Application settings, read from environment variables (and a .env file in development).

Every environment-specific value lives here, never hard-coded elsewhere.
Field names map to upper-case env vars: `zoho_mode` <- ZOHO_MODE.
"""

from enum import StrEnum
from functools import lru_cache
from typing import Self

from pydantic import SecretStr, model_validator
from pydantic_settings import BaseSettings, SettingsConfigDict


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
        env_file=("../.env", ".env"),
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

    # Encrypts users' Zoho refresh tokens at rest (ADR-0002). Required from slice S1.
    token_encryption_key: SecretStr = SecretStr("")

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
