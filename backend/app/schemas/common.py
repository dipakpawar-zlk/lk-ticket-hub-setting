"""Shapes shared by several endpoints (docs/04-api.md conventions)."""

from pydantic import BaseModel


class Page[T](BaseModel):
    """A paginated list: `{ items, total, page, page_size }`."""

    items: list[T]
    total: int
    page: int
    page_size: int
