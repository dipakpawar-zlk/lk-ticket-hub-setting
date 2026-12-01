"""The migrations apply, reverse and match the models (no drift). Runs on SQLite, no Docker."""

from pathlib import Path

import pytest
from alembic import command
from alembic.config import Config
from sqlalchemy import create_engine, inspect

BACKEND = Path(__file__).resolve().parent.parent


def _config(url: str, monkeypatch: pytest.MonkeyPatch) -> Config:
    monkeypatch.setenv("DATABASE_URL", url)
    from app.config import get_settings

    get_settings.cache_clear()
    config = Config(str(BACKEND / "alembic.ini"))
    config.set_main_option("script_location", str(BACKEND / "migrations"))
    return config


def test_upgrade_creates_tables_downgrade_removes_them_and_models_match(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    url = f"sqlite:///{tmp_path / 'm.db'}"
    config = _config(url, monkeypatch)

    command.upgrade(config, "head")
    engine = create_engine(url)
    assert {"users", "audit_log", "invites", "settings"} <= set(inspect(engine).get_table_names())

    command.check(config)  # raises if the models and the migrations disagree

    command.downgrade(config, "0001_baseline")
    assert not {"users", "audit_log", "invites", "settings"} & set(inspect(engine).get_table_names())
    engine.dispose()
