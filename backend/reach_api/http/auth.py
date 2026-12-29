from typing import Annotated

from fastapi import APIRouter, Depends, Request, Response
from pydantic import BaseModel, ConfigDict, StringConstraints
from sqlalchemy.engine import Engine
from sqlalchemy.orm import Session

from reach_api.http.errors import ApiProblem, DatabaseUnavailable
from reach_api.identity.credentials import MAX_PASSWORD_LENGTH, MAX_USERNAME_INPUT, MIN_PASSWORD_LENGTH, InvalidCredentials
from reach_api.identity.permissions import Permission, Principal, read_principal
from reach_api.identity.sessions import PasswordChangeRejected, change_password, lock_valid_session, login, logout, recheck_session
from reach_api.persistence.models import BrowserSession
from reach_api.settings import Settings

router = APIRouter(prefix="/auth")


class LoginInput(BaseModel):
    model_config = ConfigDict(extra="forbid")
    username: Annotated[str, StringConstraints(min_length=1, max_length=MAX_USERNAME_INPUT)]
    password: Annotated[str, StringConstraints(min_length=1, max_length=MAX_PASSWORD_LENGTH)]


class PasswordChangeInput(BaseModel):
    model_config = ConfigDict(extra="forbid")
    current_password: Annotated[str, StringConstraints(min_length=1, max_length=MAX_PASSWORD_LENGTH)]
    new_password: Annotated[str, StringConstraints(min_length=MIN_PASSWORD_LENGTH, max_length=MAX_PASSWORD_LENGTH)]


def settings(request: Request) -> Settings:
    return request.app.state.settings


def engine(request: Request) -> Engine:
    db_engine = request.app.state.engine
    if db_engine is None:
        raise DatabaseUnavailable
    return db_engine


def require_origin(request: Request) -> None:
    if request.headers.getlist("origin") != [settings(request).browser_origin]:
        raise ApiProblem(403, "invalid_origin", "The request origin could not be verified.")


def secure_cookie(config: Settings) -> bool:
    return config.browser_origin.startswith("https://")


def cookie_name(config: Settings) -> str:
    return "__Host-reach_session" if secure_cookie(config) else "reach_session_dev"


def session_token(request: Request) -> str | None:
    return request.cookies.get(cookie_name(settings(request)))


@router.post("/login", status_code=204, dependencies=[Depends(require_origin)])
def sign_in(payload: LoginInput, request: Request) -> Response:
    config = settings(request)
    try:
        token = login(engine(request), payload.username, payload.password, old_token=session_token(request))
    except InvalidCredentials:
        raise ApiProblem(401, "invalid_credentials", "The username or password is incorrect.") from None
    response = Response(status_code=204, headers={"Cache-Control": "no-store"})
    set_session_cookie(response, config, token)
    return response


def set_session_cookie(response: Response, config: Settings, token: str) -> None:
    response.set_cookie(cookie_name(config), token, max_age=config.session_absolute_seconds,
                        secure=secure_cookie(config), httponly=True, samesite="lax", path="/")


def session_required() -> ApiProblem:
    return ApiProblem(401, "authentication_required", "Sign in to continue.")


def lock_request_session(db: Session, request: Request, principal: Principal) -> BrowserSession:
    config = settings(request)
    try:
        account, session, _ = lock_valid_session(db, session_token(request), idle_seconds=config.session_idle_seconds,
                                                  absolute_seconds=config.session_absolute_seconds)
    except InvalidCredentials:
        raise session_required() from None
    if account.id != principal.id:
        raise session_required()
    return session


def recheck_request_session(request: Request, session: BrowserSession) -> None:
    config = settings(request)
    try:
        recheck_session(session, idle_seconds=config.session_idle_seconds,
                        absolute_seconds=config.session_absolute_seconds)
    except InvalidCredentials:
        raise session_required() from None


def require_principal(request: Request) -> Principal:
    config = settings(request)
    token = session_token(request)
    if token is None:
        raise session_required()
    try:
        return read_principal(engine(request), token, idle_seconds=config.session_idle_seconds,
                              absolute_seconds=config.session_absolute_seconds)
    except InvalidCredentials:
        raise session_required() from None


def require_permission(permission: Permission):
    def grant(principal: Annotated[Principal, Depends(require_principal)]) -> Principal:
        if permission not in principal.permissions:
            raise ApiProblem(403, "forbidden", "You do not have permission for this action.")
        return principal
    return grant


@router.get("/me")
def current_user(response: Response, principal: Annotated[Principal, Depends(require_permission(Permission.READ_PROFILE))]) -> Principal:
    response.headers["Cache-Control"] = "no-store"
    return principal


def clear_session_response(config: Settings) -> Response:
    response = Response(status_code=204, headers={"Cache-Control": "no-store"})
    response.delete_cookie(cookie_name(config), secure=secure_cookie(config), httponly=True, samesite="lax", path="/")
    return response


@router.post("/logout", status_code=204, dependencies=[Depends(require_origin)])
def sign_out(request: Request) -> Response:
    config = settings(request)
    try:
        logout(engine(request), session_token(request), idle_seconds=config.session_idle_seconds,
               absolute_seconds=config.session_absolute_seconds)
    except InvalidCredentials:
        raise session_required() from None
    return clear_session_response(config)


@router.post("/password", status_code=204, dependencies=[Depends(require_origin)])
def password_change(payload: PasswordChangeInput, request: Request) -> Response:
    config = settings(request)
    try:
        change_password(engine(request), session_token(request), payload.current_password, payload.new_password,
                        idle_seconds=config.session_idle_seconds, absolute_seconds=config.session_absolute_seconds)
    except InvalidCredentials:
        raise session_required() from None
    except PasswordChangeRejected as exc:
        raise ApiProblem(400, "password_change_rejected", str(exc)) from None
    return clear_session_response(config)
