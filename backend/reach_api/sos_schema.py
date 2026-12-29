"""Versioned client-supplied SOS intake envelopes.

All values are reported by the client; none assert identity, provenance, or
coordinator verification. Authorization and version conflicts belong to the
intake service, not this request schema.
"""

from datetime import UTC, datetime
from typing import Annotated, Literal
from uuid import UUID

from pydantic import (
    AwareDatetime, BaseModel, ConfigDict, Discriminator, Field, StringConstraints, Tag,
    ValidationInfo, field_validator,
)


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


ShortText = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=100)]
LocationText = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=200)]
Notes = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=1000)]
ReportedNeed = Literal["yes", "no", "unknown"]


class SOSMetadata(_RequestModel):
    reporter_name: ShortText | None = None
    reporter_type: Literal["individual", "caregiver", "other", "unknown"]
    source: ShortText
    relationship: ShortText | None = Field(default=None, validate_default=True)
    emergency_type: ShortText
    hazards: Notes | None = None
    address: LocationText | None = None
    locality: LocationText | None = None
    landmark: LocationText | None = None
    accuracy_m: Annotated[float, Field(strict=True, ge=0, allow_inf_nan=False)] | None = None
    medical: ReportedNeed = "unknown"
    mobility: ReportedNeed = "unknown"
    evacuation: ReportedNeed = "unknown"
    accessible_transport: ReportedNeed = "unknown"
    shelter: ReportedNeed = "unknown"
    support_notes: Notes | None = None

    @field_validator("reporter_name", "source", "relationship", "emergency_type", "hazards",
                     "address", "locality", "landmark", "support_notes")
    @classmethod
    def metadata_text(cls, value: str | None) -> str | None:
        return database_text(value)

    @field_validator("relationship")
    @classmethod
    def caregiver_relationship(cls, value: str | None, info: ValidationInfo) -> str | None:
        if info.data.get("reporter_type") == "caregiver" and value is None:
            raise ValueError("a caregiver must report a relationship or explicit unknown")
        return value


def database_text(value: str | None) -> str | None:
    if value is not None:
        if '\0' in value:
            raise ValueError("text cannot contain a null character")
        value.encode("utf-8")
    return value


class SOSLocationV2(SOSLocation):
    @field_validator("label")
    @classmethod
    def location_text(cls, value: str | None) -> str | None:
        return database_text(value)


class SOSPayloadV2(SOSPayload):
    location: SOSLocationV2
    metadata: SOSMetadata

    @field_validator("description", "household_label", "contact")
    @classmethod
    def payload_text(cls, value: str | None) -> str | None:
        return database_text(value)


class SOSMessageV2(SOSMessageV1):
    schema_version: Literal[2]
    expected_case_version: Annotated[int, Field(strict=True, ge=1, le=2147483647)] | None = Field(
        default=None, validate_default=True,
    )
    payload: SOSPayloadV2
    correction_reason: ShortText | None = Field(default=None, validate_default=True)

    @field_validator("expected_case_version")
    @classmethod
    def expected_version_on_corrections(cls, value: int | None, info: ValidationInfo) -> int | None:
        if value is None and info.data.get("report_version", 1) > 1:
            raise ValueError("expected_case_version is required for a correction")
        return value

    @field_validator("created_at", mode="before")
    @classmethod
    def created_at_is_iso_timestamp(cls, value: object) -> object:
        # Pydantic also accepts numeric strings as Unix timestamps; the v2
        # contract requires a timestamp with an explicit offset.
        return datetime.fromisoformat(value) if isinstance(value, str) else value

    @field_validator("created_at")
    @classmethod
    def created_at_in_utc(cls, value: datetime) -> datetime:
        try:
            return value.astimezone(UTC)
        except OverflowError:
            raise ValueError("created_at is outside the supported UTC range") from None

    @field_validator("correction_reason")
    @classmethod
    def reason_on_corrections(cls, value: str | None, info: ValidationInfo) -> str | None:
        version = info.data.get("report_version")
        if version is not None and ((version > 1) != (value is not None)):
            raise ValueError("a reason is required for a correction only")
        return database_text(value)


def synthetic_schema_version(value: object) -> str | None:
    version = value.get("schema_version") if isinstance(value, dict) else getattr(value, "schema_version", None)
    return str(version) if type(version) is int and version in (1, 2) else None


SyntheticSOSMessage = Annotated[
    Annotated[SOSMessageV1, Tag("1")] | Annotated[SOSMessageV2, Tag("2")],
    Discriminator(synthetic_schema_version),
]
