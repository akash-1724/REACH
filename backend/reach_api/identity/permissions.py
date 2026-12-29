from enum import StrEnum
from uuid import UUID

from pydantic import BaseModel
from sqlalchemy.engine import Engine
from sqlalchemy.orm import Session

from reach_api.identity.credentials import InvalidCredentials
from reach_api.identity.roles import Role
from reach_api.identity.sessions import lock_valid_session


class Permission(StrEnum):
    READ_PROFILE = "account:read-self"
    CHANGE_OWN_PASSWORD = "account:change-own-password"
    ADMIN_CHECK = "account:admin-check"
    EDIT_SELF = "account:edit-self"
    LIST_USERS = "account:list-users"
    MANAGE_USERS = "account:manage-users"
    INCIDENT_READ = "incident:read"
    VERIFY_INFORMATION = "incident:verify"
    ASSOCIATE_CASES = "incident:associate"
    SET_PRIORITY_POLICY = "incident:priority-policy"
    CHANGE_PRIORITY = "incident:priority-change"
    MANAGE_ALERTS = "incident:alert-manage"
    SOS_SUBMIT = "sos:submit"
    SOS_SYNTHETIC = "sos:synthetic"


SELF_SERVICE = frozenset({Permission.READ_PROFILE, Permission.CHANGE_OWN_PASSWORD, Permission.EDIT_SELF})
ADMIN_PERMISSIONS = frozenset({Permission.ADMIN_CHECK, Permission.LIST_USERS, Permission.MANAGE_USERS})


def permissions_for_role(role: Role) -> frozenset[Permission]:
    if role == Role.ADMINISTRATOR:
        return SELF_SERVICE | ADMIN_PERMISSIONS
    if role == Role.AFFECTED_INDIVIDUAL:
        return SELF_SERVICE | {Permission.SOS_SUBMIT}
    if role == Role.DISASTER_COORDINATOR:
        return SELF_SERVICE | {
            Permission.INCIDENT_READ, Permission.SOS_SYNTHETIC,
            Permission.VERIFY_INFORMATION, Permission.ASSOCIATE_CASES,
            Permission.SET_PRIORITY_POLICY, Permission.CHANGE_PRIORITY,
            Permission.MANAGE_ALERTS,
        }
    return SELF_SERVICE


class Principal(BaseModel):
    id: UUID
    username: str
    role: Role
    permissions: tuple[Permission, ...]


def read_principal(engine: Engine, token: str | None, *, idle_seconds: int, absolute_seconds: int) -> Principal:
    with Session(engine) as db, db.begin():
        account, session, now = lock_valid_session(db, token, idle_seconds=idle_seconds, absolute_seconds=absolute_seconds)
        try:
            role = Role(account.role)
        except ValueError:
            raise InvalidCredentials from None
        permissions = permissions_for_role(role)
        session.last_activity_at = max(session.last_activity_at, now)
        return Principal(id=account.id, username=account.username, role=role, permissions=tuple(sorted(permissions)))
