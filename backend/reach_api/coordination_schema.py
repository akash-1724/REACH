from typing import Annotated, Literal
from uuid import UUID

from pydantic import AfterValidator, BaseModel, ConfigDict, Field, StringConstraints, model_validator

from reach_api.sos_schema import database_text


class RequestModel(BaseModel):
    model_config = ConfigDict(extra="forbid")


Label = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=100),
                  AfterValidator(database_text)]
Positive = Annotated[int, Field(strict=True, ge=1)]
PhaseFilter = Literal["all", "pending", "conflicting", "stale", "duplicates", "reassessment",
                      "overdue", "escalated", "unranked"]


class Search(RequestModel):
    scope_id: UUID
    search: Annotated[str, StringConstraints(max_length=4000), AfterValidator(database_text)] = ""
    filter: PhaseFilter = "all"
    sort: Literal["default", "oldest", "newest"] = "default"
    page: Positive = 1
    page_size: Annotated[int, Field(strict=True, ge=1, le=100)] = 25
    case_id: UUID | None = None


class Level(RequestModel):
    name: Label
    followup_minutes: Positive
    escalation_minutes: Positive


class Policy(RequestModel):
    levels: Annotated[list[Level], Field(min_length=1, max_length=100)]
    stale_minutes: Positive

    @model_validator(mode="after")
    def unique_names(self):
        if len({level.name.casefold() for level in self.levels}) != len(self.levels):
            raise ValueError("Urgency levels must have distinct names.")
        return self


REVIEW_KINDS = frozenset({"confirm", "correct", "defer", "clarify"})
PAIR_KINDS = frozenset({"candidate", "separate", "link", "unlink"})
PRIORITY_KINDS = frozenset({"urgency", "override", "withdraw"})
ALERT_KINDS = frozenset({"acknowledge", "escalate", "followup"})


class Command(RequestModel):
    scope_id: UUID
    version: Annotated[str, StringConstraints(min_length=1, max_length=200), AfterValidator(database_text)]
    action_id: UUID
    kind: Literal["confirm", "correct", "defer", "clarify", "candidate", "separate", "link", "unlink",
                  "policy", "urgency", "override", "withdraw", "acknowledge", "escalate", "followup"]
    reason: Annotated[str, StringConstraints(min_length=1, max_length=4000), AfterValidator(database_text)]
    case_id: UUID | None = None
    other_id: UUID | None = None
    needs: Annotated[list[Label], Field(max_length=100)] | None = None
    urgency: Label | None = None
    position: Positive | None = None
    policy: Policy | None = None
    alert_id: UUID | None = None

    @model_validator(mode="after")
    def action_fields(self):
        if not self.reason.strip():
            raise ValueError("A reason is required.")
        required = {"case_id"} if self.kind != "policy" else {"policy"}
        if self.kind in PAIR_KINDS:
            required.add("other_id")
        if self.kind in ALERT_KINDS:
            required.add("alert_id")
        extra = {"correct": "needs", "urgency": "urgency", "override": "position"}.get(self.kind)
        if extra:
            required.add(extra)
        for field in ("case_id", "other_id", "needs", "urgency", "position", "policy", "alert_id"):
            if (getattr(self, field) is not None) != (field in required):
                raise ValueError("The action fields do not match its kind.")
        if self.needs is not None and len(self.needs) != len(set(self.needs)):
            raise ValueError("Verified needs must be distinct.")
        return self
