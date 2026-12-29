from datetime import UTC, datetime
import unicodedata
from uuid import UUID

from sqlalchemy import func, select, update
from sqlalchemy.engine import Engine
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from reach_api.identity.credentials import InvalidCredentials, canonical_username, hash_password, verify_password
from reach_api.identity.roles import Role
from reach_api.persistence.models import Account, BootstrapState, BrowserSession


class AccountOperationRejected(ValueError):
    pass


class AccountConflict(AccountOperationRejected):
    pass


class AccountNotFound(AccountOperationRejected):
    pass


class PermissionDenied(Exception):
    pass


def normalize_display_name(value: str | None) -> str | None:
    if value is None:
        return None
    if any(unicodedata.category(char) == "Cc" for char in value):
        raise ValueError("Display name cannot contain control characters.")
    value = value.strip()
    if len(value) > 100:
        raise ValueError("Display name must be at most 100 characters.")
    return value or None


def _mark_changed(account: Account) -> None:
    account.version += 1
    account.updated_at = datetime.now(UTC)


def lock_account_by_name(db: Session, username: str) -> Account | None:
    return db.scalar(select(Account).where(Account.username == username).with_for_update())


def revoke_account_sessions(db: Session, account_id: UUID, now: datetime) -> None:
    db.execute(
        update(BrowserSession)
        .where(BrowserSession.account_id == account_id, BrowserSession.revoked_at.is_(None))
        .values(revoked_at=now)
    )


def _lock_management(db: Session) -> BootstrapState:
    return db.scalars(select(BootstrapState).where(BootstrapState.id == 1).with_for_update()).one()


def _authorize_operator(db: Session, username: str, password: str) -> Account:
    try:
        username = canonical_username(username)
    except ValueError:
        verify_password(None, password)
        raise InvalidCredentials("Operator authentication failed.") from None
    actor = lock_account_by_name(db, username)
    matches = verify_password(actor.password_hash if actor else None, password)
    if actor is None or not matches or not actor.active or actor.role != Role.ADMINISTRATOR:
        raise InvalidCredentials("Operator authentication failed.")
    return actor


def _insert_account(db: Session, username: str, encoded_password: str, role: Role, display_name: str | None = None) -> UUID:
    account = Account(username=username, password_hash=encoded_password, role=Role(role).value, display_name=display_name)
    db.add(account)
    try:
        db.flush()
    except IntegrityError as exc:
        if getattr(exc.orig, "sqlstate", None) != "23505":
            raise
        raise AccountConflict("Username already exists.") from None
    return account.id


def bootstrap(engine: Engine, username: str, password: str) -> UUID:
    username = canonical_username(username)
    encoded = hash_password(password)
    with Session(engine) as db, db.begin():
        state = _lock_management(db)
        if state.completed:
            raise AccountOperationRejected("Initial administrator was already provisioned.")
        account_id = _insert_account(db, username, encoded, Role.ADMINISTRATOR)
        state.completed = True
        return account_id


def provision(engine: Engine, operator: str, credential: str, username: str, password: str, role: Role) -> UUID:
    username = canonical_username(username)
    with Session(engine) as db, db.begin():
        _lock_management(db)
        _authorize_operator(db, operator, credential)
        return _insert_account(db, username, hash_password(password), role)


def update_account(engine: Engine, operator: str, credential: str, username: str, *, role: Role | None = None, disable: bool = False) -> None:
    username = canonical_username(username)
    if (role is None) == (not disable):
        raise AccountOperationRejected("Choose one account operation.")
    with Session(engine) as db, db.begin():
        _lock_management(db)
        _authorize_operator(db, operator, credential)
        target = lock_account_by_name(db, username)
        if target is None:
            raise AccountOperationRejected("Account not found.")
        new_role = Role(role).value if role is not None else target.role
        new_active = target.active and not disable
        _change_security(db, target, role=new_role, active=new_active)


def _browser_actor(db: Session, token: str | None, *, idle_seconds: int, absolute_seconds: int, admin: bool) -> Account:
    # Imported lazily because sessions uses the shared account locking helpers.
    from reach_api.identity.permissions import Permission, permissions_for_role
    from reach_api.identity.sessions import lock_valid_session

    actor, session, now = lock_valid_session(db, token, idle_seconds=idle_seconds, absolute_seconds=absolute_seconds)
    try:
        grants = permissions_for_role(Role(actor.role))
    except ValueError:
        raise InvalidCredentials from None
    if (Permission.MANAGE_USERS if admin else Permission.EDIT_SELF) not in grants:
        raise PermissionDenied
    session.last_activity_at = max(session.last_activity_at, now)
    return actor


def _target(db: Session, target_id: UUID, version: int) -> Account:
    target = db.scalar(select(Account).where(Account.id == target_id).with_for_update())
    if target is None:
        raise AccountNotFound("Account not found.")
    if target.version != version:
        raise AccountConflict("Account version has changed.")
    return target


def _change_security(db: Session, target: Account, *, role: str, active: bool) -> None:
    if role == target.role and active == target.active:
        return
    if target.active and target.role == Role.ADMINISTRATOR and (not active or role != Role.ADMINISTRATOR):
        count = db.scalar(select(func.count()).select_from(Account).where(
            Account.active.is_(True), Account.role == Role.ADMINISTRATOR))
        if count == 1:
            raise AccountConflict("Cannot remove the last active administrator.")
    target.role = role
    target.active = active
    _mark_changed(target)
    revoke_account_sessions(db, target.id, datetime.now(UTC))


def admin_create(engine: Engine, token: str | None, username: str, password: str, role: Role,
                 display_name: str | None = None, *, idle_seconds: int, absolute_seconds: int) -> Account:
    username = canonical_username(username)
    display_name = normalize_display_name(display_name)
    role = Role(role)
    with Session(engine, expire_on_commit=False) as db, db.begin():
        _lock_management(db)
        _browser_actor(db, token, idle_seconds=idle_seconds, absolute_seconds=absolute_seconds, admin=True)
        account_id = _insert_account(db, username, hash_password(password), role, display_name)
        return db.scalars(select(Account).where(Account.id == account_id)).one()


def admin_update_profile(engine: Engine, token: str | None, target_id: UUID, version: int,
                         display_name: str | None, *, idle_seconds: int, absolute_seconds: int) -> Account:
    display_name = normalize_display_name(display_name)
    with Session(engine, expire_on_commit=False) as db, db.begin():
        _lock_management(db)
        _browser_actor(db, token, idle_seconds=idle_seconds, absolute_seconds=absolute_seconds, admin=True)
        target = _target(db, target_id, version)
        if target.display_name != display_name:
            target.display_name = display_name
            _mark_changed(target)
        return target


def admin_set_role(engine: Engine, token: str | None, target_id: UUID, version: int, role: Role,
                   *, idle_seconds: int, absolute_seconds: int) -> Account:
    role = Role(role)
    with Session(engine, expire_on_commit=False) as db, db.begin():
        _lock_management(db)
        actor = _browser_actor(db, token, idle_seconds=idle_seconds, absolute_seconds=absolute_seconds, admin=True)
        if actor.id == target_id:
            raise AccountConflict("Cannot change your own role.")
        target = _target(db, target_id, version)
        _change_security(db, target, role=role.value, active=target.active)
        return target


def admin_set_status(engine: Engine, token: str | None, target_id: UUID, version: int, active: bool,
                     *, idle_seconds: int, absolute_seconds: int) -> Account:
    if not isinstance(active, bool):
        raise ValueError("Invalid account status.")
    with Session(engine, expire_on_commit=False) as db, db.begin():
        _lock_management(db)
        actor = _browser_actor(db, token, idle_seconds=idle_seconds, absolute_seconds=absolute_seconds, admin=True)
        if actor.id == target_id:
            raise AccountConflict("Cannot change your own status.")
        target = _target(db, target_id, version)
        _change_security(db, target, role=target.role, active=active)
        return target


def admin_reset_password(engine: Engine, token: str | None, target_id: UUID, version: int, password: str,
                         *, idle_seconds: int, absolute_seconds: int) -> Account:
    with Session(engine, expire_on_commit=False) as db, db.begin():
        _lock_management(db)
        actor = _browser_actor(db, token, idle_seconds=idle_seconds, absolute_seconds=absolute_seconds, admin=True)
        if actor.id == target_id:
            raise AccountConflict("Cannot reset your own password.")
        target = _target(db, target_id, version)
        if verify_password(target.password_hash, password):
            raise AccountConflict("The new password must differ from the current password.")
        target.password_hash = hash_password(password)
        _mark_changed(target)
        revoke_account_sessions(db, target.id, datetime.now(UTC))
        return target


def read_own_profile(engine: Engine, token: str | None, *, idle_seconds: int, absolute_seconds: int) -> Account:
    with Session(engine, expire_on_commit=False) as db, db.begin():
        return _browser_actor(db, token, idle_seconds=idle_seconds, absolute_seconds=absolute_seconds, admin=False)


def update_own_profile(engine: Engine, token: str | None, version: int, display_name: str | None,
                       *, idle_seconds: int, absolute_seconds: int) -> Account:
    display_name = normalize_display_name(display_name)
    with Session(engine, expire_on_commit=False) as db, db.begin():
        actor = _browser_actor(db, token, idle_seconds=idle_seconds, absolute_seconds=absolute_seconds, admin=False)
        if actor.version != version:
            raise AccountConflict("Account version has changed.")
        if actor.display_name != display_name:
            actor.display_name = display_name
            _mark_changed(actor)
        return actor
