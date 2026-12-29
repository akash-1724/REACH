"""Private coordinator verification, priority and follow-up endpoints."""

from contextlib import contextmanager
from datetime import UTC, datetime
from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, Depends, Request, Response
from sqlalchemy import select
from sqlalchemy.orm import Session

from reach_api.coordination import ScopeView, lock_scope, not_found, response
from reach_api.coordination_actions import apply
from reach_api.policy_preview import record_preview, require_preview
from reach_api.coordination_schema import ALERT_KINDS, PAIR_KINDS, PRIORITY_KINDS, REVIEW_KINDS, Command, Search
from reach_api.http.auth import engine, lock_request_session, recheck_request_session, require_origin, require_permission, settings
from reach_api.http.phase3_access import require_scope
from reach_api.http.sos import check_live
from reach_api.identity.permissions import Permission, Principal
from reach_api.persistence.models import CoordinatorScope, RecordScope

router = APIRouter()
Coordinator = Annotated[Principal, Depends(require_permission(Permission.INCIDENT_READ))]
ACTION_GRANTS = {
    **dict.fromkeys(REVIEW_KINDS, Permission.VERIFY_INFORMATION),
    **dict.fromkeys(PAIR_KINDS, Permission.ASSOCIATE_CASES),
    **dict.fromkeys(PRIORITY_KINDS, Permission.CHANGE_PRIORITY),
    **dict.fromkeys(ALERT_KINDS, Permission.MANAGE_ALERTS),
    "policy": Permission.SET_PRIORITY_POLICY,
}


@contextmanager
def session(request: Request, principal: Principal):
    with Session(engine(request)) as db, db.begin():
        live_session = lock_request_session(db, request, principal)
        check_live(db, principal, Permission.INCIDENT_READ)
        yield db, live_session
        # A request may have waited for a scope lock across its session expiry.
        recheck_request_session(request, live_session)


def scope_view(db: Session, principal: Principal, scope_id: UUID, permission: Permission | None = None,
               *, write: bool = False) -> ScopeView:
    require_scope(db, principal, scope_id, permission)
    if not lock_scope(db, scope_id, read=not write):
        raise not_found()
    return ScopeView(db, scope_id, datetime.now(UTC))


@router.get("/verification/scopes")
def scopes(request: Request, reply: Response, principal: Coordinator):
    with session(request, principal) as (db, _):
        scopes = db.execute(select(RecordScope.id, RecordScope.name)
                            .join(CoordinatorScope, CoordinatorScope.scope_id == RecordScope.id)
                            .where(CoordinatorScope.user_id == principal.id).order_by(RecordScope.name, RecordScope.id))
        reply.headers["Cache-Control"] = "no-store"
        return {"items": [{"id": str(scope_id), "name": name} for scope_id, name in scopes]}


@router.post("/verification/search", dependencies=[Depends(require_origin)])
@router.post("/priority/search", dependencies=[Depends(require_origin)])
@router.post("/alerts/search", dependencies=[Depends(require_origin)])
def search(payload: Search, request: Request, reply: Response, principal: Coordinator):
    with session(request, principal) as (db, _):
        view = scope_view(db, principal, payload.scope_id)
        reply.headers["Cache-Control"] = "no-store"
        result = response(view, filters=payload, priority=not request.url.path.endswith("/verification/search"))
        result["sweep_seconds"] = settings(request).followup_sweep_seconds
        return result


@router.post("/verification/actions", dependencies=[Depends(require_origin)])
@router.post("/alerts/actions", dependencies=[Depends(require_origin)])
def action(payload: Command, request: Request, reply: Response, principal: Coordinator):
    with session(request, principal) as (db, live_session):
        view = scope_view(db, principal, payload.scope_id, ACTION_GRANTS[payload.kind], write=True)
        recheck_request_session(request, live_session)
        require_preview(db, view, principal.id, payload)
        result = apply(db, view, payload, principal.id)
    reply.headers["Cache-Control"] = "no-store"
    return result


@router.post("/priority/preview", dependencies=[Depends(require_origin)])
def policy_preview(payload: Command, request: Request, reply: Response, principal: Coordinator):
    with session(request, principal) as (db, live_session):
        view = scope_view(db, principal, payload.scope_id, Permission.SET_PRIORITY_POLICY)
        recheck_request_session(request, live_session)
        result = record_preview(db, view, principal.id, payload)
    reply.headers["Cache-Control"] = "no-store"
    return result


@router.post("/verification/evidence", dependencies=[Depends(require_origin)])
def evidence(payload: Search, request: Request, reply: Response, principal: Coordinator):
    """Structured rule inputs for a single source; list responses carry rule codes only."""
    with session(request, principal) as (db, _):
        view = scope_view(db, principal, payload.scope_id)
        if payload.case_id not in view.sources:
            raise not_found()
        reply.headers["Cache-Control"] = "no-store"
        return {"items": view.evidence(payload.case_id), "version": view.version()}
