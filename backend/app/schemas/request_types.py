"""Request-type definitions and the Settings request-type endpoints' shapes (ADR-0004, PRD E2, E3).

`Definition` is validated for SHAPE here (on every draft save). The checks against live Zoho field
metadata happen at publish time, in `services/request_types.py`.
"""

import uuid
from datetime import datetime
from typing import Annotated, Literal, Self

from pydantic import BaseModel, ConfigDict, Field, StringConstraints, model_validator

Key = Annotated[str, StringConstraints(pattern=r"^[a-z][a-z0-9_]{0,39}$")]
Text = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=80)]

InputType = Literal["text", "textarea", "number", "date", "select", "file"]


class FieldDef(BaseModel):
    model_config = ConfigDict(extra="forbid")

    key: Key
    label: Text
    input: InputType
    required: bool = False
    help: Annotated[str, Field(max_length=200)] = ""
    options: Annotated[
        list[Annotated[str, Field(min_length=1, max_length=80)]], Field(max_length=50)
    ] = []
    accept: Annotated[list[str], Field(max_length=10)] = []
    max_mb: Annotated[int, Field(ge=1, le=100)] = 25
    multiple: bool = False

    @model_validator(mode="after")
    def _valid(self) -> Self:
        if self.input == "select":
            if not self.options:
                raise ValueError("A select field needs at least one option.")
            if len(set(self.options)) != len(self.options):
                raise ValueError("Each option can only be listed once.")
        return self


class UpdateFieldAction(BaseModel):
    model_config = ConfigDict(extra="forbid", populate_by_name=True)

    kind: Literal["update_field"]
    from_: Annotated[Key, Field(alias="from")]
    zoho_field: Annotated[str, Field(min_length=1, max_length=80)]


class SetValueAction(BaseModel):
    model_config = ConfigDict(extra="forbid")

    kind: Literal["set_value"]
    zoho_field: Annotated[str, Field(min_length=1, max_length=80)]
    # May be empty in a draft (the Do Not Contact seed has none). Publishing requires a value.
    value: Annotated[str, Field(max_length=200)]


class AttachFilesAction(BaseModel):
    model_config = ConfigDict(extra="forbid", populate_by_name=True)

    kind: Literal["attach_files"]
    from_: Annotated[Key, Field(alias="from")]


Action = Annotated[
    UpdateFieldAction | SetValueAction | AttachFilesAction, Field(discriminator="kind")
]


class Definition(BaseModel):
    model_config = ConfigDict(extra="forbid")

    fields: Annotated[list[FieldDef], Field(max_length=30)]
    actions: Annotated[list[Action], Field(max_length=40)]

    @model_validator(mode="after")
    def _references(self) -> Self:
        by_key = {f.key: f for f in self.fields}
        if len(by_key) != len(self.fields):
            raise ValueError("Each form field needs its own key.")
        for action in self.actions:
            if action.kind in ("update_field", "attach_files"):
                source = by_key.get(action.from_)
                if source is None:
                    raise ValueError(
                        f"The action refers to a form field that doesn't exist: {action.from_}."
                    )
                if action.kind == "update_field" and source.input == "file":
                    raise ValueError("Files are attached to the Lead, not written to a Lead field.")
                if action.kind == "attach_files" and source.input != "file":
                    raise ValueError("Only a file field can be attached to the Lead.")
        return self

    def as_json(self) -> dict[str, object]:
        return self.model_dump(mode="json", by_alias=True)


EMPTY_DEFINITION = Definition(fields=[], actions=[])


class TypeCreate(BaseModel):
    model_config = ConfigDict(extra="forbid")

    key: Key
    name: Text
    description: Annotated[str, Field(max_length=300)] = ""


class DraftSave(BaseModel):
    model_config = ConfigDict(extra="forbid")

    name: Text | None = None
    description: Annotated[str, Field(max_length=300)] | None = None
    definition: Definition
    #: The `token` of the type as the editor loaded it. A save is refused if it no longer matches.
    token: str | None = None


class VersionOut(BaseModel):
    version: int
    published_at: datetime
    published_by: uuid.UUID | None
    field_count: int
    action_count: int


class TypeSummary(BaseModel):
    id: uuid.UUID
    key: str
    name: str
    description: str
    is_builtin: bool
    is_active: bool
    current_version: int | None
    has_draft: bool
    field_count: int
    actions_summary: str


class TypeDetail(TypeSummary):
    #: The unpublished work in progress, or None.
    draft: dict[str, object] | None
    #: The published definition agents use, or None before the first publish.
    current_definition: dict[str, object] | None
    versions: list[VersionOut]
    #: A fingerprint of everything editable, so a proposal can notice later changes.
    token: str


class Problem(BaseModel):
    code: str
    message: str
    action_index: int | None = None
    zoho_field: str | None = None


class ValidationOut(BaseModel):
    ok: bool
    problems: list[Problem]


class LeadFieldOut(BaseModel):
    api_name: str
    label: str
    type: str
    read_only: bool
    picklist: list[str]
