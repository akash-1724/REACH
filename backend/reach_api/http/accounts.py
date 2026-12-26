from datetime import datetime
from typing import Annotated, Literal
from uuid import UUID

from fastapi import APIRouter, Depends, Query, Request, Response
from pydantic import BaseModel, ConfigDict, Field, StringConstraints, field_validator
from sqlalchemy import func, or_, select
from sqlalchemy.orm import Session

from reach_api.http.auth import engine, require_origin, require_permission, session_required, session_token, settings
from reach_api.http.errors import ApiProblem
from reach_api.identity.accounts import (AccountConflict, AccountNotFound, PermissionDenied, admin_create,
    admin_reset_password, admin_set_role, admin_set_status, admin_update_profile, normalize_display_name,
    update_own_profile)
from reach_api.identity.credentials import InvalidCredentials
from reach_api.identity.permissions import Permission, Principal
from reach_api.identity.roles import Role
from reach_api.persistence.models import Account

router = APIRouter()


class AccountOutput(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: UUID
    username: str
    display_name: str | None
    role: Role
    active: bool
    created_at: datetime | None
    updated_at: datetime | None
    version: int


class AccountPage(BaseModel):
    items: list[AccountOutput]
    total: int
    page: int
    page_size: int


class StrictInput(BaseModel):
    model_config = ConfigDict(extra="forbid")


class CreateInput(StrictInput):
    username: Annotated[str, StringConstraints(min_length=1, max_length=128)]
    display_name: str | None = None
    role: Role
    password: Annotated[str, StringConstraints(min_length=12, max_length=128)]
    _display_name = field_validator('display_name')(normalize_display_name)


class ProfileInput(StrictInput):
    display_name: str | None
    version: Annotated[int, Field(ge=1, strict=True)]
    _display_name = field_validator('display_name')(normalize_display_name)


class RoleInput(StrictInput):
    role: Role
    version: Annotated[int, Field(ge=1, strict=True)]


class StatusInput(StrictInput):
    active: Annotated[bool, Field(strict=True)]
    version: Annotated[int, Field(ge=1, strict=True)]


class ResetInput(StrictInput):
    password: Annotated[str, StringConstraints(min_length=12, max_length=128)]
    version: Annotated[int, Field(ge=1, strict=True)]


@router.get('/admin/users', response_model=AccountPage)
def list_users(request: Request, response: Response,
               principal: Annotated[Principal, Depends(require_permission(Permission.LIST_USERS))],
               search: Annotated[str, Query(max_length=100)] = '', role: Role | None = None,
               active: bool | None = None,
               sort: Literal['username', 'display_name', 'role', 'active', 'created_at', 'updated_at'] = 'username',
               direction: Literal['asc', 'desc'] = 'asc',
               page: Annotated[int, Query(ge=1, le=1000000)] = 1,
               page_size: Annotated[int, Query(ge=1, le=100)] = 25) -> AccountPage:
    del principal
    response.headers['Cache-Control'] = 'no-store'
    predicates = []
    if search:
        literal = search.replace('\\', '\\\\').replace('%', '\\%').replace('_', '\\_')
        predicates.append(or_(Account.username.ilike(f'%{literal}%', escape='\\'),
                              Account.display_name.ilike(f'%{literal}%', escape='\\')))
    if role is not None:
        predicates.append(Account.role == role.value)
    if active is not None:
        predicates.append(Account.active == active)
    column = getattr(Account, sort)
    ordering = column.asc() if direction == 'asc' else column.desc()
    with Session(engine(request)) as db:
        total = db.scalar(select(func.count()).select_from(Account).where(*predicates))
        rows = db.scalars(select(Account).where(*predicates).order_by(ordering.nulls_last(), Account.id.asc())
                          .offset((page - 1) * page_size).limit(page_size)).all()
        return AccountPage(items=[AccountOutput.model_validate(row) for row in rows], total=total or 0,
                           page=page, page_size=page_size)


@router.get('/admin/users/{account_id}', response_model=AccountOutput)
def get_user(account_id: UUID, request: Request, response: Response,
             principal: Annotated[Principal, Depends(require_permission(Permission.LIST_USERS))]) -> AccountOutput:
    del principal
    response.headers['Cache-Control'] = 'no-store'
    with Session(engine(request)) as db:
        account = db.get(Account, account_id)
        if account is None:
            raise ApiProblem(404, 'not_found', 'The account was not found.')
        return AccountOutput.model_validate(account)


@router.get('/account/profile', response_model=AccountOutput)
def get_profile(request: Request, response: Response,
                principal: Annotated[Principal, Depends(require_permission(Permission.READ_PROFILE))]) -> AccountOutput:
    response.headers['Cache-Control'] = 'no-store'
    with Session(engine(request)) as db:
        account = db.get(Account, principal.id)
        if account is None:
            raise ApiProblem(404, 'not_found', 'The account was not found.')
        return AccountOutput.model_validate(account)


def mutate(request: Request, response: Response, operation, *args) -> AccountOutput:
    config = settings(request)
    try:
        result = operation(engine(request), session_token(request), *args,
                           idle_seconds=config.session_idle_seconds,
                           absolute_seconds=config.session_absolute_seconds)
        response.headers['Cache-Control'] = 'no-store'
        return AccountOutput.model_validate(result)
    except InvalidCredentials:
        raise session_required() from None
    except PermissionDenied:
        raise ApiProblem(403, 'forbidden', 'You do not have permission for this action.') from None
    except AccountNotFound:
        raise ApiProblem(404, 'not_found', 'The account was not found.') from None
    except AccountConflict:
        raise ApiProblem(409, 'conflict', 'The account change could not be completed.') from None
    except ValueError:
        raise ApiProblem(422, 'invalid_request', 'The request input is invalid.') from None


@router.post('/admin/users', status_code=201, response_model=AccountOutput, dependencies=[Depends(require_origin)])
def create_user(payload: CreateInput, request: Request, response: Response,
                principal: Annotated[Principal, Depends(require_permission(Permission.MANAGE_USERS))]) -> AccountOutput:
    return mutate(request, response, admin_create, payload.username, payload.password, payload.role, payload.display_name)


@router.patch('/admin/users/{account_id}', response_model=AccountOutput, dependencies=[Depends(require_origin)])
def edit_user(account_id: UUID, payload: ProfileInput, request: Request, response: Response,
              principal: Annotated[Principal, Depends(require_permission(Permission.MANAGE_USERS))]) -> AccountOutput:
    return mutate(request, response, admin_update_profile, account_id, payload.version, payload.display_name)


@router.patch('/admin/users/{account_id}/role', response_model=AccountOutput, dependencies=[Depends(require_origin)])
def set_role(account_id: UUID, payload: RoleInput, request: Request, response: Response,
             principal: Annotated[Principal, Depends(require_permission(Permission.MANAGE_USERS))]) -> AccountOutput:
    return mutate(request, response, admin_set_role, account_id, payload.version, payload.role)


@router.patch('/admin/users/{account_id}/status', response_model=AccountOutput, dependencies=[Depends(require_origin)])
def set_status(account_id: UUID, payload: StatusInput, request: Request, response: Response,
               principal: Annotated[Principal, Depends(require_permission(Permission.MANAGE_USERS))]) -> AccountOutput:
    return mutate(request, response, admin_set_status, account_id, payload.version, payload.active)


@router.post('/admin/users/{account_id}/password-reset', response_model=AccountOutput, dependencies=[Depends(require_origin)])
def reset_password(account_id: UUID, payload: ResetInput, request: Request, response: Response,
                   principal: Annotated[Principal, Depends(require_permission(Permission.MANAGE_USERS))]) -> AccountOutput:
    return mutate(request, response, admin_reset_password, account_id, payload.version, payload.password)


@router.patch('/account/profile', response_model=AccountOutput, dependencies=[Depends(require_origin)])
def edit_profile(payload: ProfileInput, request: Request, response: Response,
                 principal: Annotated[Principal, Depends(require_permission(Permission.EDIT_SELF))]) -> AccountOutput:
    return mutate(request, response, update_own_profile, payload.version, payload.display_name)
