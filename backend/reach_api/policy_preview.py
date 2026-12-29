"""Bind the reviewed impact to the precise command without retaining draft text."""
from hashlib import sha256
from json import dumps
from uuid import UUID

from sqlalchemy import ForeignKey, String
from sqlalchemy.orm import Mapped, Session, mapped_column

from reach_api.coordination import ScopeView
from reach_api.coordination_actions import preview
from reach_api.coordination_schema import Command
from reach_api.http.errors import ApiProblem
from reach_api.persistence.coordination import ReviewEvent
from reach_api.persistence.models import Base


class PolicyPreview(Base):
    __tablename__ = "policy_preview"
    scope_id: Mapped[UUID] = mapped_column(ForeignKey("record_scope.id"), primary_key=True)
    actor_id: Mapped[UUID] = mapped_column(ForeignKey("account.id"), primary_key=True)
    fingerprint: Mapped[str] = mapped_column(String(64))


def fingerprint(command: Command, impact: dict) -> str:
    return sha256(dumps([command.model_dump(mode="json"), impact], sort_keys=True).encode()).hexdigest()


def record_preview(db: Session, view: ScopeView, actor: UUID, command: Command) -> dict:
    # The HTTP handler holds the actor lock and a shared lock on this scope.
    impact = preview(view, command)
    db.merge(PolicyPreview(scope_id=view.id, actor_id=actor, fingerprint=fingerprint(command, impact)))
    return impact


def require_preview(db: Session, view: ScopeView, actor: UUID, command: Command) -> None:
    # apply() authorises and checks the original immutable receipt on retry.
    if command.kind != "policy" or db.get(ReviewEvent, command.action_id) is not None:
        return
    impact = preview(view, command)
    pending = db.get(PolicyPreview, (view.id, actor), with_for_update=True)
    if pending is None or pending.fingerprint != fingerprint(command, impact):
        raise ApiProblem(409, "preview_required", "Review the current policy impact before confirming.")
    db.delete(pending)
