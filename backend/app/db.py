"""Database connection (SQLAlchemy 2, synchronous).

Sync is deliberate (ADR-0001 notes): FastAPI runs plain `def` endpoints in a thread
pool, and sync code is easier to read, debug and test while learning.
"""

from collections.abc import Iterator
from functools import lru_cache

from sqlalchemy import Engine, create_engine, text
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.orm import Session, sessionmaker

from app.config import get_settings


@lru_cache
def get_engine() -> Engine:
    # pool_pre_ping: transparently replace connections the database has closed.
    return create_engine(get_settings().database_url, pool_pre_ping=True)


@lru_cache
def _session_factory() -> sessionmaker[Session]:
    return sessionmaker(bind=get_engine(), autoflush=False, expire_on_commit=False)


def get_session() -> Iterator[Session]:
    """FastAPI dependency: one session per HTTP request, always closed afterwards."""
    session = _session_factory()()
    try:
        yield session
    finally:
        session.close()


def database_is_reachable() -> bool:
    """True if a trivial query succeeds. Used by the health check."""
    try:
        with get_engine().connect() as conn:
            conn.execute(text("SELECT 1"))
        return True
    except SQLAlchemyError:
        return False
