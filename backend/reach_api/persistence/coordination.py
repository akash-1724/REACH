"""Phase 3 projections and append-only action receipts."""

from datetime import datetime
from uuid import UUID, uuid4

from sqlalchemy import BigInteger, CheckConstraint, DateTime, ForeignKey, Identity, Index, String, Text, text
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.orm import Mapped, mapped_column

from reach_api.persistence.models import Base


class ReviewScope(Base):
    __tablename__ = "review_scope"

    scope_id: Mapped[UUID] = mapped_column(ForeignKey("record_scope.id"), primary_key=True)
    version: Mapped[UUID] = mapped_column(default=uuid4)
    policy: Mapped[dict | None] = mapped_column(JSONB(none_as_null=True))
    last_sweep: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))


class ReviewEvent(Base):
    __tablename__ = "review_event"
    __table_args__ = (Index("review_event_scope_sequence", "scope_id", "sequence"),)

    action_id: Mapped[UUID] = mapped_column(primary_key=True)
    sequence: Mapped[int] = mapped_column(BigInteger, Identity(), unique=True)
    scope_id: Mapped[UUID] = mapped_column(ForeignKey("record_scope.id"))
    actor_id: Mapped[UUID | None] = mapped_column(ForeignKey("account.id"))
    kind: Mapped[str] = mapped_column(String(32))
    at: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    reason: Mapped[str] = mapped_column(Text)
    case_id: Mapped[UUID | None] = mapped_column(ForeignKey("incident.id"))
    other_id: Mapped[UUID | None] = mapped_column(ForeignKey("incident.id"))
    details: Mapped[dict] = mapped_column(JSONB)
    command: Mapped[dict | None] = mapped_column(JSONB(none_as_null=True))


class SourceReview(Base):
    __tablename__ = "source_review"

    report_id: Mapped[UUID] = mapped_column(ForeignKey("source_report.id"), primary_key=True)
    latest_id: Mapped[UUID] = mapped_column(ForeignKey("review_event.action_id"))
    confirmed_id: Mapped[UUID | None] = mapped_column(ForeignKey("review_event.action_id"))


class ReviewPair(Base):
    __tablename__ = "review_pair"
    __table_args__ = (
        CheckConstraint("low_id < high_id", name="review_pair_canonical"),
        Index("review_pair_scope", "scope_id"),
    )

    low_id: Mapped[UUID] = mapped_column(ForeignKey("incident.id"), primary_key=True)
    high_id: Mapped[UUID] = mapped_column(ForeignKey("incident.id"), primary_key=True)
    scope_id: Mapped[UUID] = mapped_column(ForeignKey("record_scope.id"))
    latest_id: Mapped[UUID] = mapped_column(ForeignKey("review_event.action_id"))


class CaseMembership(Base):
    __tablename__ = "case_membership"
    __table_args__ = (
        CheckConstraint("member_id <> anchor_id", name="case_membership_not_self"),
        Index("case_membership_scope_anchor", "scope_id", "anchor_id"),
    )

    member_id: Mapped[UUID] = mapped_column(ForeignKey("incident.id"), primary_key=True)
    anchor_id: Mapped[UUID] = mapped_column(ForeignKey("incident.id"))
    scope_id: Mapped[UUID] = mapped_column(ForeignKey("record_scope.id"))
    link_id: Mapped[UUID] = mapped_column(ForeignKey("review_event.action_id"))


class CasePriority(Base):
    __tablename__ = "case_priority"
    __table_args__ = (
        CheckConstraint("override_position >= 1", name="case_priority_positive_position"),
        Index("case_priority_scope", "scope_id"),
    )

    case_id: Mapped[UUID] = mapped_column(ForeignKey("incident.id"), primary_key=True)
    scope_id: Mapped[UUID] = mapped_column(ForeignKey("record_scope.id"))
    urgency: Mapped[str | None] = mapped_column(String(100))
    standalone_urgency: Mapped[str | None] = mapped_column(String(100))
    override_position: Mapped[int | None] = mapped_column()
    override_id: Mapped[UUID | None] = mapped_column(ForeignKey("review_event.action_id"))


class FollowupCycle(Base):
    __tablename__ = "followup_cycle"
    __table_args__ = (
        Index("followup_cycle_due", "scope_id", "due_at", postgresql_where=text("due_at IS NOT NULL")),
        Index("followup_cycle_active_alert", "scope_id", "alert_anchor_id", unique=True,
              postgresql_where=text("alert_anchor_id IS NOT NULL")),
        CheckConstraint("alert_anchor_id IS NULL OR alert_id IS NOT NULL", name="followup_cycle_active_requires_alert"),
    )

    case_id: Mapped[UUID] = mapped_column(ForeignKey("incident.id"), primary_key=True)
    scope_id: Mapped[UUID] = mapped_column(ForeignKey("record_scope.id"))
    cycle_id: Mapped[UUID] = mapped_column(default=uuid4, unique=True)
    followed_up_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    due_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    escalate_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    alert_id: Mapped[UUID | None] = mapped_column(unique=True)
    alert_anchor_id: Mapped[UUID | None] = mapped_column(ForeignKey("incident.id"))
    detected_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    alert_due_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    alert_escalate_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    acknowledged_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    escalated_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
