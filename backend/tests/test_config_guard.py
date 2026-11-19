"""The ADR-0003 safety guard: real (production) Zoho only when APP_ENV=production."""

import pytest
from pydantic import ValidationError

from app.config import AppEnv, Settings, ZohoMode


def test_defaults_are_safe() -> None:
    settings = Settings(_env_file=None, app_env="development")

    assert settings.zoho_mode is ZohoMode.FAKE


@pytest.mark.parametrize("app_env", ["development", "test", "staging"])
def test_production_zoho_is_refused_outside_production(app_env: str) -> None:
    with pytest.raises(ValidationError, match="ZOHO_MODE=production is only allowed"):
        Settings(_env_file=None, app_env=app_env, zoho_mode="production")


def test_production_zoho_is_allowed_in_production() -> None:
    settings = Settings(_env_file=None, app_env="production", zoho_mode="production")

    assert settings.app_env is AppEnv.PRODUCTION
    assert settings.zoho_mode is ZohoMode.PRODUCTION


def test_sandbox_zoho_is_allowed_in_staging() -> None:
    settings = Settings(_env_file=None, app_env="staging", zoho_mode="sandbox")

    assert settings.zoho_mode is ZohoMode.SANDBOX
