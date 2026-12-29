from datetime import datetime
from uuid import UUID, uuid4

from sqlalchemy import JSON, CheckConstraint, Float, ForeignKey, ForeignKeyConstraint, Index, String, Text, UniqueConstraint, func, text
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.orm import DeclarativeBase, Mapped, mapped_column
from sqlalchemy.types import DateTime

from reach_api.identity.roles import Role


class Base(DeclarativeBase):
    pass


class Account(Base):
    __tablename__ = "account"
    __table_args__ = (
        CheckConstraint("username ~ '^[a-z0-9._-]{3,64}$'", name="account_canonical_username"),
        CheckConstraint("role IN (" + ", ".join(f"'{role.value}'" for role in Role) + ")", name="account_role"),
        CheckConstraint("version >= 1", name="account_version"),
    )

    id: Mapped[UUID] = mapped_column(primary_key=True, default=uuid4)
    username: Mapped[str] = mapped_column(String(64), unique=True)
    password_hash: Mapped[str] = mapped_column(String(255))
    role: Mapped[str] = mapped_column(String(32))
    active: Mapped[bool] = mapped_column(server_default=text("true"))
    version: Mapped[int] = mapped_column(server_default=text("1"))
    display_name: Mapped[str | None] = mapped_column(String(100))
    created_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), server_default=func.now())
    updated_at: Mapped[datetime | None] = mapped_column("modified_at", DateTime(timezone=True), server_default=func.now())


class RecordScope(Base):
    __tablename__ = "record_scope"

    id: Mapped[UUID] = mapped_column(primary_key=True, default=uuid4)
    name: Mapped[str] = mapped_column(String(100), unique=True)


class Household(Base):
    __tablename__ = "household"

    id: Mapped[UUID] = mapped_column(primary_key=True, default=uuid4)
    scope_id: Mapped[UUID] = mapped_column(ForeignKey("record_scope.id"), index=True)
    label: Mapped[str | None] = mapped_column(String(100))


class HouseholdMember(Base):
    __tablename__ = "household_member"

    household_id: Mapped[UUID] = mapped_column(ForeignKey("household.id"), primary_key=True)
    user_id: Mapped[UUID] = mapped_column(ForeignKey("account.id"), primary_key=True)


class CoordinatorScope(Base):
    __tablename__ = "coordinator_scope"

    scope_id: Mapped[UUID] = mapped_column(ForeignKey("record_scope.id"), primary_key=True)
    user_id: Mapped[UUID] = mapped_column(ForeignKey("account.id"), primary_key=True)


class Incident(Base):
    __tablename__ = "incident"
    __table_args__ = (CheckConstraint("case_version >= 1", name="incident_case_version"),)

    id: Mapped[UUID] = mapped_column(primary_key=True, default=uuid4)
    scope_id: Mapped[UUID] = mapped_column(ForeignKey("record_scope.id"), index=True)
    case_version: Mapped[int] = mapped_column(server_default=text("1"))
    delivery_status: Mapped[str] = mapped_column(String(32), server_default=text("'received'"))
    team_acceptance_status: Mapped[str] = mapped_column(String(32), server_default=text("'not_assigned'"))
    rescue_progress_status: Mapped[str] = mapped_column(String(32), server_default=text("'not_started'"))


class SourceReport(Base):
    __tablename__ = "source_report"

    id: Mapped[UUID] = mapped_column(primary_key=True)
    household_id: Mapped[UUID] = mapped_column(ForeignKey("household.id"), index=True)
    incident_id: Mapped[UUID] = mapped_column(ForeignKey("incident.id"), index=True)
    reporter_id: Mapped[UUID] = mapped_column(ForeignKey("account.id"))


class SourceReportRevision(Base):
    __tablename__ = "source_report_revision"
    __table_args__ = (
        UniqueConstraint("report_id", "report_version", name="source_report_revision_version"),
        CheckConstraint("report_version >= 1", name="source_report_revision_positive_version"),
        CheckConstraint("people_count > 0", name="source_report_revision_people_count"),
    )

    id: Mapped[UUID] = mapped_column(primary_key=True, default=uuid4)
    report_id: Mapped[UUID] = mapped_column(ForeignKey("source_report.id"))
    report_version: Mapped[int] = mapped_column()
    actor_id: Mapped[UUID] = mapped_column(ForeignKey("account.id"))
    channel: Mapped[str] = mapped_column(String(32))
    is_synthetic: Mapped[bool] = mapped_column(server_default=text("false"))
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    received_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    distress_description: Mapped[str] = mapped_column(Text)
    latitude: Mapped[float] = mapped_column(Float)
    longitude: Mapped[float] = mapped_column(Float)
    location_label: Mapped[str | None] = mapped_column(String(200))
    household_label: Mapped[str | None] = mapped_column(String(100))
    contact: Mapped[str | None] = mapped_column(String(200))
    people_count: Mapped[int] = mapped_column()
    reported_metadata: Mapped[dict | None] = mapped_column(JSONB(none_as_null=True))


class IntakeMessage(Base):
    __tablename__ = "intake_message"
    __table_args__ = (
        UniqueConstraint("report_id", "report_version", name="intake_message_report_version"),
        ForeignKeyConstraint(["report_id", "report_version"], ["source_report_revision.report_id", "source_report_revision.report_version"], name="intake_message_revision_fk"),
        CheckConstraint("report_version >= 1 AND accepted_case_version >= 1", name="intake_message_positive_versions"),
    )

    id: Mapped[UUID] = mapped_column(primary_key=True)
    report_id: Mapped[UUID] = mapped_column(ForeignKey("source_report.id"))
    report_version: Mapped[int] = mapped_column()
    actor_id: Mapped[UUID] = mapped_column(ForeignKey("account.id"))
    normalized_envelope: Mapped[dict] = mapped_column(JSON)
    case_id: Mapped[UUID] = mapped_column(ForeignKey("incident.id"))
    accepted_case_version: Mapped[int] = mapped_column()
    received_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())


class NeedSnapshot(Base):
    __tablename__ = "need_snapshot"
    __table_args__ = (UniqueConstraint("revision_id", "category", "confirmation", name="need_snapshot_unique"),)

    id: Mapped[UUID] = mapped_column(primary_key=True, default=uuid4)
    revision_id: Mapped[UUID] = mapped_column(ForeignKey("source_report_revision.id"), index=True)
    category: Mapped[str] = mapped_column(String(64))
    confirmation: Mapped[str] = mapped_column(String(32), server_default=text("'reporter_confirmed'"))


class CaseEvent(Base):
    __tablename__ = "case_event"
    __table_args__ = (Index("case_event_incident_time", "incident_id", "occurred_at", "id"),)

    id: Mapped[UUID] = mapped_column(primary_key=True, default=uuid4)
    incident_id: Mapped[UUID] = mapped_column(ForeignKey("incident.id"))
    actor_id: Mapped[UUID] = mapped_column(ForeignKey("account.id"))
    event_type: Mapped[str] = mapped_column(String(32))
    reason: Mapped[str | None] = mapped_column(String(100))
    report_version: Mapped[int | None] = mapped_column()
    case_version: Mapped[int] = mapped_column()
    occurred_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    conflict_evidence: Mapped[dict | None] = mapped_column(JSONB(none_as_null=True))


class BootstrapState(Base):
    __tablename__ = "bootstrap_state"
    __table_args__ = (CheckConstraint("id = 1", name="bootstrap_singleton"),)

    id: Mapped[int] = mapped_column(primary_key=True, autoincrement=False)
    completed: Mapped[bool] = mapped_column(server_default=text("false"))


class BrowserSession(Base):
    __tablename__ = "browser_session"
    __table_args__ = (
        Index("session_active_account", "account_id", postgresql_where=text("revoked_at IS NULL")),
    )

    digest: Mapped[str] = mapped_column(String(64), primary_key=True)
    account_id: Mapped[UUID] = mapped_column(ForeignKey("account.id"))
    issued_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    last_activity_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    revoked_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))


class ThrottleCounter(Base):
    __tablename__ = "throttle_counter"
    __table_args__ = (
        CheckConstraint("scope IN ('username', 'source')", name="throttle_scope"),
        CheckConstraint("attempts > 0", name="throttle_attempts"),
        Index("throttle_window_start", "window_start"),
    )

    scope: Mapped[str] = mapped_column(String(8), primary_key=True)
    key: Mapped[str] = mapped_column(String(64), primary_key=True)
    window_start: Mapped[datetime] = mapped_column(DateTime(timezone=True), primary_key=True)
    attempts: Mapped[int] = mapped_column()


class AuditEvent(Base):
    __tablename__ = "identity_audit_event"
    __table_args__ = (Index("identity_audit_occurred_at", "occurred_at"),)

    id: Mapped[UUID] = mapped_column(primary_key=True, default=uuid4)
    occurred_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    action: Mapped[str] = mapped_column(String(32))
    outcome: Mapped[str] = mapped_column(String(24))
    actor_id: Mapped[UUID | None] = mapped_column()
    target_id: Mapped[UUID | None] = mapped_column()
    account_version: Mapped[int | None] = mapped_column()
