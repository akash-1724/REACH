from datetime import datetime
from uuid import UUID, uuid4

from sqlalchemy import CheckConstraint, ForeignKey, Index, String, func, text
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
