"""Database tables (SQLAlchemy models). Tables are added slice by slice; see docs/03-data-model.md.

Every model inherits from `Base`, so Alembic can discover all tables for migrations.
"""

from sqlalchemy.orm import DeclarativeBase


class Base(DeclarativeBase):
    pass


__all__ = ["Base"]
