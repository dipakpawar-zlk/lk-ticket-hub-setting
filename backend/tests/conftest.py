"""Shared test setup.

Tests run with APP_ENV=test and the fake Zoho, and never read a developer's .env file.
"""

import os
import uuid
from collections.abc import Callable, Iterator

import pytest
from sqlalchemy import StaticPool, create_engine
from sqlalchemy.orm import Session, sessionmaker

from app.models import Base, Role, User, UserStatus

os.environ.setdefault("APP_ENV", "test")
os.environ.setdefault("ZOHO_MODE", "fake")


@pytest.fixture(autouse=True)
def _fresh_settings(monkeypatch: pytest.MonkeyPatch) -> Iterator[None]:
    """Ignore any local .env and reload settings for every test."""
    from app import db
    from app.config import Settings, get_settings

    monkeypatch.setitem(Settings.model_config, "env_file", None)
    get_settings.cache_clear()
    db.get_engine.cache_clear()
    yield
    get_settings.cache_clear()
    db.get_engine.cache_clear()


# --- Database and user helpers for Settings tests -------------------------------------------
# Unit tests use an in-memory SQLite database, so they need no Docker. The migration test below
# and `make test-backend` (RUN_DB_TESTS=1) cover the real PostgreSQL side.


@pytest.fixture
def session_factory() -> Iterator[sessionmaker[Session]]:
    engine = create_engine(
        "sqlite://", poolclass=StaticPool, connect_args={"check_same_thread": False}
    )
    Base.metadata.create_all(engine)
    yield sessionmaker(bind=engine, autoflush=False, expire_on_commit=False)
    engine.dispose()


@pytest.fixture
def make_user(session_factory: sessionmaker[Session]) -> Callable[..., User]:
    def _make(
        role: Role | None = Role.AGENT,
        status: UserStatus = UserStatus.ACTIVE,
        email: str | None = None,
    ) -> User:
        user_id = uuid.uuid4()
        with session_factory() as session:
            user = User(
                id=user_id,
                zoho_user_id=f"zoho-{user_id}",
                email=email or f"{user_id}@example.test",
                full_name="Test User",
                role=role,
                status=status,
            )
            session.add(user)
            session.commit()
            return user

    return _make
