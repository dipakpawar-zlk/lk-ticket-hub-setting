"""The migrations apply, reverse and match the models (no drift). Runs on SQLite, no Docker."""

import os
import uuid
from pathlib import Path

import pytest
from alembic import command
from alembic.config import Config
from sqlalchemy import create_engine, inspect, text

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
    assert {
        "users",
        "audit_log",
        "invites",
        "settings",
        "request_types",
        "change_proposals",
    } <= set(inspect(engine).get_table_names())

    command.check(config)  # raises if the models and the migrations disagree

    command.downgrade(config, "0001_baseline")
    assert not {
        "users",
        "audit_log",
        "invites",
        "settings",
        "request_types",
        "change_proposals",
    } & set(inspect(engine).get_table_names())
    engine.dispose()


def test_the_built_in_request_types_are_seeded(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    url = f"sqlite:///{tmp_path / 's.db'}"
    config = _config(url, monkeypatch)

    command.upgrade(config, "head")

    engine = create_engine(url)
    with engine.connect() as conn:
        rows = conn.execute(
            text(
                "SELECT key, is_builtin, is_active, current_version_id, draft_definition "
                "FROM request_types ORDER BY key"
            )
        ).all()
        versions = conn.execute(
            text("SELECT request_type_id, version FROM request_type_versions")
        ).all()
    engine.dispose()
    by_key = {row[0]: row for row in rows}
    assert set(by_key) == {"address_change", "do_not_contact", "evidence_upload"}
    assert all(row[1] for row in rows)  # all built in
    for key in ("address_change", "evidence_upload"):
        assert by_key[key][2] and by_key[key][3] is not None and by_key[key][4] is None
    # Do Not Contact is a draft with no Lead Status value: an admin must choose it first.
    dnc = by_key["do_not_contact"]
    assert not dnc[2] and dnc[3] is None and '"value": ""' in dnc[4]
    assert [v[1] for v in versions] == [1, 1]


@pytest.mark.skipif(
    not os.environ.get("RUN_DB_TESTS"),
    reason="needs a running PostgreSQL; set RUN_DB_TESTS=1 (`make test-backend` does)",
)
def test_migrations_and_seeds_work_on_postgresql(monkeypatch: pytest.MonkeyPatch) -> None:
    """The same checks against real PostgreSQL, in a throwaway schema so no data is touched."""
    from app.config import get_settings

    base_url = os.environ["DATABASE_URL"]
    schema = f"mig_{uuid.uuid4().hex[:8]}"
    admin = create_engine(base_url)
    with admin.begin() as conn:
        conn.execute(text(f"CREATE SCHEMA {schema}"))
    separator = "&" if "?" in base_url else "?"
    url = f"{base_url}{separator}options=-csearch_path%3D{schema}"
    try:
        config = _config(url, monkeypatch)
        get_settings.cache_clear()
        command.upgrade(config, "head")
        command.check(config)  # the models and the migrations agree on PostgreSQL too
        engine = create_engine(url)
        with engine.connect() as conn:
            rows = conn.execute(
                text(
                    "SELECT key, is_active, current_version_id IS NOT NULL, "
                    "draft_definition IS NULL FROM request_types ORDER BY key"
                )
            ).all()
        engine.dispose()
        assert [(r[0], r[1], r[2], r[3]) for r in rows] == [
            ("address_change", True, True, True),  # the draft is a real SQL NULL, not JSON null
            ("do_not_contact", False, False, False),
            ("evidence_upload", True, True, True),
        ]
        command.downgrade(config, "base")
    finally:
        with admin.begin() as conn:
            conn.execute(text(f"DROP SCHEMA {schema} CASCADE"))
        admin.dispose()


def test_a_database_url_containing_a_percent_sign_still_migrates(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    """Regression: a % in the URL (an encoded password, or PostgreSQL options) crashed alembic."""
    folder = tmp_path / "with%percent"
    folder.mkdir()
    url = f"sqlite:///{(folder / 'm.db').as_posix()}"
    config = _config(url, monkeypatch)

    command.upgrade(config, "head")

    engine = create_engine(url)
    assert "users" in set(inspect(engine).get_table_names())
    engine.dispose()
