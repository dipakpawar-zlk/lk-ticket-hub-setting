"""The declarative base and column types shared by all models."""

from sqlalchemy import JSON, BigInteger, Integer
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.orm import DeclarativeBase


class Base(DeclarativeBase):
    pass


# JSONB on PostgreSQL (the real database). Plain JSON elsewhere, so unit tests can run on SQLite.
JSONType = JSON(none_as_null=True).with_variant(JSONB(none_as_null=True), "postgresql")

# SQLite only auto-numbers INTEGER primary keys, so tests get Integer where PostgreSQL gets BIGINT.
BigIntPk = BigInteger().with_variant(Integer(), "sqlite")
