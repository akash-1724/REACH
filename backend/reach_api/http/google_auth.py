from datetime import UTC, datetime, timedelta
from secrets import token_urlsafe
from typing import Annotated, Literal

import httpx
from authlib.common.errors import AuthlibBaseError
from fastapi import APIRouter, Depends, Request, Response
from joserfc.errors import JoseError
from pydantic import BaseModel, ConfigDict, StringConstraints
from sqlalchemy import delete, select
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.orm import Session
from starlette.responses import RedirectResponse

from reach_api.http.auth import engine, require_origin, secure_cookie, session_token, set_session_cookie, settings
from reach_api.http.errors import ApiProblem
from reach_api.identity import google_provider
from reach_api.identity.credentials import InvalidCredentials, MAX_PASSWORD_LENGTH, verify_password
from reach_api.identity.google_flow import complete_enrollment, complete_sign_in, enrollment_session
from reach_api.identity.sessions import token_digest
from reach_api.persistence.google_auth import GoogleApproval, GoogleAttempt, GoogleLink

router = APIRouter(prefix="/auth/google")
ATTEMPT_SECONDS = 300


class EnrollmentInput(BaseModel):
    model_config = ConfigDict(extra="forbid")
    password: Annotated[str, StringConstraints(min_length=1, max_length=MAX_PASSWORD_LENGTH)]


def browser_cookie(request: Request) -> str:
    return "__Host-reach_google" if secure_cookie(settings(request)) else "reach_google_dev"


@router.get("/availability")
def availability(request: Request, response: Response) -> dict[str, bool]:
    response.headers["Cache-Control"] = "no-store"
    db_engine = request.app.state.engine
    if not settings(request).google_sign_in_configured or db_engine is None:
        return {"available": False}
    try:
        with db_engine.connect() as connection:
            connection.execute(select(GoogleAttempt.state_digest).limit(0))
    except SQLAlchemyError:
        return {"available": False}
    return {"available": True}


@router.get("/enrollment")
def enrollment_status(request: Request, response: Response) -> dict[str, bool]:
    response.headers["Cache-Control"] = "no-store"
    config = settings(request)
    if not config.google_sign_in_configured:
        return {"available": False, "linked": False, "approved": False}
    with Session(engine(request)) as db, db.begin():
        try:
            account, _, now = enrollment_session(db, config, session_token(request))
        except InvalidCredentials:
            raise ApiProblem(401, "authentication_required", "Sign in to continue.") from None
        linked = db.get(GoogleLink, account.id) is not None
        approval = db.get(GoogleApproval, account.id)
        return {"available": True, "linked": linked,
                "approved": not linked and approval is not None and approval.expires_at > now}


@router.post("/start/{operation}", dependencies=[Depends(require_origin)])
def start(operation: Literal["login", "enroll"], request: Request, response: Response,
          payload: EnrollmentInput | None = None) -> dict[str, str]:
    config = settings(request)
    if not config.google_sign_in_configured:
        raise ApiProblem(404, "not_found", "Google sign-in is unavailable.")
    state, binding, nonce, verifier = (token_urlsafe(32) for _ in range(4))
    with Session(engine(request)) as db, db.begin():
        session_digest = approval_id = None
        if operation == "enroll":
            try:
                account, browser_session, now = enrollment_session(db, config, session_token(request))
                if payload is None or not verify_password(account.password_hash, payload.password):
                    raise InvalidCredentials
            except InvalidCredentials:
                raise ApiProblem(401, "authentication_required", "Check your REACH password and sign-in session.") from None
            approval = db.get(GoogleApproval, account.id)
            if approval is None or approval.expires_at <= now or db.get(GoogleLink, account.id) is not None:
                raise ApiProblem(409, "google_approval_required", "A current Google linking approval is required.")
            session_digest, approval_id = browser_session.digest, approval.approval_id
        now = datetime.now(UTC)
        db.execute(delete(GoogleAttempt).where(GoogleAttempt.expires_at <= now))
        db.add(GoogleAttempt(state_digest=token_digest(state), browser_digest=token_digest(binding),
                             nonce=nonce, verifier=verifier, session_digest=session_digest, approval_id=approval_id,
                             started_at=now, expires_at=now + timedelta(seconds=ATTEMPT_SECONDS)))
    url = google_provider.authorization_url(config, state=state, nonce=nonce, verifier=verifier)
    response.headers["Cache-Control"] = "no-store"
    response.set_cookie(browser_cookie(request), binding, max_age=ATTEMPT_SECONDS, path="/",
                        secure=secure_cookie(config), httponly=True, samesite="lax")
    return {"url": url}


def result(request: Request, path: str, *, consumed: bool = False, token: str | None = None) -> RedirectResponse:
    response = RedirectResponse(path, status_code=303, headers={"Cache-Control": "no-store", "Referrer-Policy": "no-referrer"})
    config = settings(request)
    if consumed:
        response.delete_cookie(browser_cookie(request), path="/", secure=secure_cookie(config),
                               httponly=True, samesite="lax")
    if token is not None:
        set_session_cookie(response, config, token)
    return response


@router.get("/callback")
def callback(request: Request) -> RedirectResponse:
    config = settings(request)
    failure = "/login?google=failed"
    params = request.query_params
    state = token_digest(params.get("state"))
    binding = token_digest(request.cookies.get(browser_cookie(request)))
    if not config.google_sign_in_configured or not state or not binding or len(params.getlist("state")) != 1:
        return result(request, failure)
    db_engine = engine(request)
    with Session(db_engine) as db, db.begin():
        attempt = db.execute(delete(GoogleAttempt).where(
            GoogleAttempt.state_digest == state, GoogleAttempt.browser_digest == binding,
            GoogleAttempt.expires_at > datetime.now(UTC),
        ).returning(GoogleAttempt)).scalar_one_or_none()
        if attempt is not None:
            db.expunge(attempt)
    if attempt is None:
        return result(request, failure)
    enroll = attempt.session_digest is not None
    destination = "/profile" if enroll else "/login"
    if params.getlist("error") == ["access_denied"]:
        return result(request, f"{destination}?google=cancelled", consumed=True)
    codes = params.getlist("code")
    if params.getlist("error") or len(codes) != 1 or not 1 <= len(codes[0]) <= 4096:
        return result(request, f"{destination}?google=failed", consumed=True)
    try:
        identity = google_provider.exchange_identity(config, code=codes[0], nonce=attempt.nonce, verifier=attempt.verifier)
        if enroll:
            complete_enrollment(db_engine, config, attempt, identity, session_token(request))
            return result(request, "/profile?google=linked", consumed=True)
        token = complete_sign_in(db_engine, attempt, identity, session_token(request))
    except (AuthlibBaseError, JoseError, httpx.HTTPError, InvalidCredentials, ValueError, KeyError, TypeError):
        return result(request, f"{destination}?google=failed", consumed=True)
    return result(request, "/dashboard", consumed=True, token=token)
