"""Explicit operator/test-only scope bindings; never exposed as an HTTP endpoint."""
from uuid import UUID

from sqlalchemy.orm import Session

from reach_api.identity.roles import Role
from reach_api.persistence.models import Account, CoordinatorScope, Household, HouseholdMember, RecordScope
from reach_api.settings import Settings


def bind_synthetic_scope(db: Session, settings: Settings, *, scope_id: UUID, scope_name: str,
                         coordinator_id: UUID, reporter_id: UUID, household_id: UUID) -> None:
    """Stage one synthetic scope and its bindings in the caller's transaction.

    Existing active accounts must have coordinator and affected-individual roles.
    Caller commits or rolls back. Only enable in an isolated loopback dev database.
    """
    if not settings.enable_synthetic_sos:
        raise ValueError('synthetic SOS is disabled')
    coordinator = db.get(Account, coordinator_id)
    reporter = db.get(Account, reporter_id)
    if (coordinator is None or not coordinator.active or coordinator.role != Role.DISASTER_COORDINATOR.value or
            reporter is None or not reporter.active or reporter.role != Role.AFFECTED_INDIVIDUAL.value):
        raise ValueError('fixture accounts must be active and have matching roles')
    db.add(RecordScope(id=scope_id, name=scope_name))
    db.flush()
    db.add_all([CoordinatorScope(scope_id=scope_id, user_id=coordinator_id),
                Household(id=household_id, scope_id=scope_id)])
    db.flush()
    db.add(HouseholdMember(household_id=household_id, user_id=reporter_id))
    db.flush()
