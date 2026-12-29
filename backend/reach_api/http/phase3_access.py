"""Live coordinator authorization for Phase 3 reads and writes.

Grant checks alone are insufficient: every target must still belong to a
current coordinator scope at the time the transaction commits.
"""

from uuid import UUID

from sqlalchemy import select
from sqlalchemy.orm import Session

from reach_api.http.sos import check_live, denied
from reach_api.identity.permissions import Permission, Principal
from reach_api.persistence.models import CoordinatorScope, Incident


PHASE3_ACTIONS = frozenset({
    Permission.VERIFY_INFORMATION,
    Permission.ASSOCIATE_CASES,
    Permission.SET_PRIORITY_POLICY,
    Permission.CHANGE_PRIORITY,
    Permission.MANAGE_ALERTS,
})


def require_scope(db: Session, principal: Principal, scope_id: UUID, action: Permission | None = None) -> None:
    if action is not None and action not in PHASE3_ACTIONS:
        raise ValueError("Expected a Phase 3 action")
    check_live(db, principal, Permission.INCIDENT_READ)
    if action is not None:
        check_live(db, principal, action)
    query = select(CoordinatorScope.scope_id).where(
        CoordinatorScope.scope_id == scope_id,
        CoordinatorScope.user_id == principal.id,
    ).with_for_update(read=True)
    if db.scalar(query) is None:
        raise denied()


def require_case(db: Session, principal: Principal, case_id: UUID, action: Permission, *,
                 lock: bool = True) -> Incident:
    if action not in PHASE3_ACTIONS:
        raise ValueError("Expected a Phase 3 action")
    check_live(db, principal, Permission.INCIDENT_READ, lock=lock)
    check_live(db, principal, action, lock=lock)
    query = select(Incident).join(
        CoordinatorScope, CoordinatorScope.scope_id == Incident.scope_id,
    ).where(Incident.id == case_id, CoordinatorScope.user_id == principal.id)
    if lock:
        query = query.with_for_update(of=Incident, read=True)
    case = db.scalar(query)
    if case is None:
        raise denied()
    return case
