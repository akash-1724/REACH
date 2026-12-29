from fastapi import APIRouter, Depends, Request, Response
from sqlalchemy import select
from sqlalchemy.exc import SQLAlchemyError
from starlette.responses import JSONResponse

from reach_api.http.accounts import router as accounts_router
from reach_api.http.sos import router as sos_router
from reach_api.http.incidents import router as incidents_router
from reach_api.http.phase3 import router as phase3_router
from reach_api.http.auth import require_permission, router as auth_router
from reach_api.http.google_auth import router as google_router
from reach_api.http.errors import DatabaseUnavailable, error
from reach_api.identity.permissions import Permission
from reach_api.persistence.models import Account

router = APIRouter(prefix="/api/v1")
router.include_router(auth_router)
router.include_router(google_router)
router.include_router(accounts_router)
router.include_router(sos_router)
router.include_router(incidents_router)
router.include_router(phase3_router)


@router.get("/account/admin-check", dependencies=[Depends(require_permission(Permission.ADMIN_CHECK))])
def admin_check(response: Response) -> dict[str, bool]:
    response.headers["Cache-Control"] = "no-store"
    return {"authorized": True}


@router.get("/health/live")
def liveness() -> dict[str, str]:
    return {"status": "ok"}


@router.get("/health/ready", response_model=None)
def readiness(request: Request) -> dict[str, str] | JSONResponse:
    engine = request.app.state.engine
    if engine is None:
        raise DatabaseUnavailable
    try:
        with engine.connect() as connection:
            connection.execute(select(Account.id).limit(0))
    except SQLAlchemyError:
        return error(request, 503, "service_unavailable", "The service is temporarily unavailable.")
    return {"status": "ready"}
