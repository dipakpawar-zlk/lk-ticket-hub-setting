"""SLA and business-hours settings: the request and response shapes (PRD E4).

All the validation rules live here, so the same rules apply whether an admin saves directly or a
team leader proposes a change (ADR-0006).
"""

from datetime import date, datetime
from typing import Annotated, Literal, Self
from zoneinfo import available_timezones

from pydantic import BaseModel, ConfigDict, Field, StringConstraints, model_validator

Day = Literal["mon", "tue", "wed", "thu", "fri", "sat", "sun"]
Clock = Annotated[str, StringConstraints(pattern=r"^([01]\d|2[0-3]):[0-5]\d$")]

MAX_SLA_BUSINESS_DAYS = 60
MAX_SLA_BUSINESS_HOURS = 720
MAX_HOLIDAYS = 100


class Sla(BaseModel):
    model_config = ConfigDict(extra="forbid")

    value: Annotated[int, Field(ge=1)]
    unit: Literal["business_days", "business_hours"]

    @model_validator(mode="after")
    def _within_limit(self) -> Self:
        limit = MAX_SLA_BUSINESS_DAYS if self.unit == "business_days" else MAX_SLA_BUSINESS_HOURS
        if self.value > limit:
            raise ValueError(f"The SLA can be at most {limit} {self.unit.replace('_', ' ')}.")
        return self


class BusinessHours(BaseModel):
    model_config = ConfigDict(extra="forbid")

    days: Annotated[list[Day], Field(min_length=1)]
    start: Clock
    end: Clock

    @model_validator(mode="after")
    def _valid(self) -> Self:
        if len(set(self.days)) != len(self.days):
            raise ValueError("Each business day can only be listed once.")
        if self.start >= self.end:
            raise ValueError("Business hours must start before they end.")
        return self


class SettingsIn(BaseModel):
    """What an admin saves (and what a team leader proposes)."""

    model_config = ConfigDict(extra="forbid")

    sla: Sla
    business_hours: BusinessHours
    timezone: str
    holidays: Annotated[list[date], Field(max_length=MAX_HOLIDAYS)]

    @model_validator(mode="after")
    def _valid(self) -> Self:
        if self.timezone not in available_timezones():
            raise ValueError("Pick a time zone from the list.")
        if len(set(self.holidays)) != len(self.holidays):
            raise ValueError("Each holiday can only be listed once.")
        return self


class SettingsOut(BaseModel):
    sla: Sla
    business_hours: BusinessHours
    timezone: str
    holidays: list[date]
    #: False once an admin has saved. True while the built-in defaults [A] are in use.
    is_default: bool
    updated_at: datetime | None
    #: A fingerprint of these values. A proposal remembers it, to notice later changes.
    version: str
    time_zones: list[str]
