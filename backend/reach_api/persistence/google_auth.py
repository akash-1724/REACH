from datetime import datetime
from uuid import UUID, uuid4

from sqlalchemy import DateTime, ForeignKey, String, UniqueConstraint
from sqlalchemy.orm import Mapped, mapped_column

from reach_api.persistence.models import Base


class GoogleApproval(Base):
    __tablename__ = "google_approval"

    account_id: Mapped[UUID] = mapped_column(ForeignKey("account.id"), primary_key=True)
    approval_id: Mapped[UUID] = mapped_column(default=uuid4)
    email: Mapped[str] = mapped_column(String(254))
    expires_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))


class GoogleLink(Base):
    __tablename__ = "google_link"
    __table_args__ = (UniqueConstraint("issuer", "subject", name="google_link_identity"),)

    account_id: Mapped[UUID] = mapped_column(ForeignKey("account.id"), primary_key=True)
    issuer: Mapped[str] = mapped_column(String(100))
    subject: Mapped[str] = mapped_column(String(255))
    linked_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))


class GoogleAttempt(Base):
    __tablename__ = "google_attempt"

    state_digest: Mapped[str] = mapped_column(String(64), primary_key=True)
    browser_digest: Mapped[str] = mapped_column(String(64))
    nonce: Mapped[str] = mapped_column(String(64))
    verifier: Mapped[str] = mapped_column(String(64))
    started_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    expires_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), index=True)
    session_digest: Mapped[str | None] = mapped_column(String(64))
    approval_id: Mapped[UUID | None]


class GoogleAccountEvent(Base):
    __tablename__ = "google_account_event"

    id: Mapped[int] = mapped_column(primary_key=True)
    actor_id: Mapped[UUID] = mapped_column(ForeignKey("account.id"))
    account_id: Mapped[UUID] = mapped_column(ForeignKey("account.id"))
    action: Mapped[str] = mapped_column(String(16))
    occurred_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))
