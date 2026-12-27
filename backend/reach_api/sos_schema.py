"""Version 1 of the client-supplied SOS intake envelope.

All values are reported by the client; none assert identity, provenance, or
coordinator verification. Authorization and version conflicts belong to the
intake service, not this request schema.
"""

from datetime import datetime
from typing import Annotated, Literal
from uuid import UUID

from pydantic import AwareDatetime, BaseModel, ConfigDict, Field, field_validator


class _RequestModel(BaseModel):
    model_config = ConfigDict(extra="forbid")


class SOSLocation(_RequestModel):
    latitude: Annotated[float, Field(strict=True, ge=-90, le=90, allow_inf_nan=False)]
    longitude: Annotated[float, Field(strict=True, ge=-180, le=180, allow_inf_nan=False)]
    confirmed: Annotated[bool, Field(strict=True)]
    label: Annotated[str, Field(max_length=200)] | None = None

    @field_validator("confirmed")
    @classmethod
    def location_must_be_confirmed(cls, value: bool) -> bool:
        if not value:
            raise ValueError("location must be confirmed")
        return value


class SOSPayload(_RequestModel):
    description: Annotated[str, Field(min_length=1, max_length=4000)]
    categories: Annotated[
        list[Literal["medical_assistance", "evacuation", "other"]],
        Field(min_length=1, max_length=3),
    ]
    people_count: Annotated[int, Field(strict=True, ge=1, le=1000)]
    location: SOSLocation
    household_label: Annotated[str, Field(max_length=100)] | None = None
    contact: Annotated[str, Field(max_length=200)] | None = None

    @field_validator("description")
    @classmethod
    def description_must_not_be_blank(cls, value: str) -> str:
        if not value.strip():
            raise ValueError("description must not be blank")
        return value

    @field_validator("categories")
    @classmethod
    def categories_must_be_unique(cls, value: list[str]) -> list[str]:
        if len(value) != len(set(value)):
            raise ValueError("categories must be unique")
        return value


class SOSMessageV1(_RequestModel):
    schema_version: Literal[1]
    message_id: UUID
    report_id: UUID
    household_id: UUID | None = None
    report_version: Annotated[int, Field(strict=True, ge=1, le=2147483647)]
    expected_case_version: Annotated[int, Field(strict=True, ge=1, le=2147483647)] | None = None
    created_at: AwareDatetime
    payload: SOSPayload

    @field_validator("schema_version", mode="before")
    @classmethod
    def schema_version_is_integer(cls, value: object) -> object:
        if type(value) is not int:
            raise ValueError("schema_version must be an integer")
        return value

    @field_validator("created_at", mode="before")
    @classmethod
    def created_at_is_timestamp(cls, value: object) -> object:
        if not isinstance(value, (str, datetime)):
            raise ValueError("created_at must be an offset-bearing timestamp")
        return value
