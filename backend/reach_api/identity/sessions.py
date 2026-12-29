import secrets
from datetime import UTC, datetime, timedelta
from hashlib import sha256

from sqlalchemy import select, update
from sqlalchemy.engine import Engine
from sqlalchemy.orm import Session

from reach_api.identity.accounts import _mark_changed, lock_account_by_name, revoke_account_sessions
from reach_api.identity.credentials import InvalidCredentials, canonical_username, hash_password, verify_password
from reach_api.persistence.models import Account, BrowserSession


def token_digest(token: str | None) -> str | None:
    if token is None or len(token) != 43 or not token.isascii():
        return None
    return sha256(token.encode("ascii")).hexdigest()


def login(engine: Engine, username: str, password: str, *, old_token: str | None = None) -> str:
    try:
        username = canonical_username(username)
    except ValueError:
        verify_password(None, password)
        raise InvalidCredentials from None
    with Session(engine) as db, db.begin():
        account = lock_account_by_name(db, username)
        matches = verify_password(account.password_hash if account else None, password)
        if account is None or not matches or not account.active:
            raise InvalidCredentials
        return issue_session(db, account, old_token)


def issue_session(db: Session, account: Account, old_token: str | None) -> str:
    """Issue a REACH session for an active account already locked by its authenticator."""
    now = datetime.now(UTC)
    if (old_digest := token_digest(old_token)) is not None:
        db.execute(update(BrowserSession).where(
            BrowserSession.account_id == account.id,
            BrowserSession.digest == old_digest,
            BrowserSession.revoked_at.is_(None),
        ).values(revoked_at=now))
    token = secrets.token_urlsafe(32)
    db.add(BrowserSession(digest=token_digest(token), account_id=account.id,
                          issued_at=now, last_activity_at=now))
    return token


def lock_valid_session(
    db: Session, token: str | None, *, idle_seconds: int, absolute_seconds: int,
) -> tuple[Account, BrowserSession, datetime]:
    digest = token_digest(token)
    if digest is None:
        raise InvalidCredentials
    account_id = db.scalar(select(BrowserSession.account_id).where(BrowserSession.digest == digest))
    if account_id is None:
        raise InvalidCredentials
    # All session mutations lock the account first, then the session row.
    account = db.scalar(select(Account).where(Account.id == account_id).with_for_update())
    if account is None or not account.active:
        raise InvalidCredentials
    session = db.scalar(select(BrowserSession).where(BrowserSession.digest == digest).with_for_update())
    if session is None:
        raise InvalidCredentials
    now = recheck_session(session, idle_seconds=idle_seconds, absolute_seconds=absolute_seconds)
    return account, session, now


def recheck_session(session: BrowserSession, *, idle_seconds: int, absolute_seconds: int) -> datetime:
    """Recheck elapsed time while retaining the already locked session row."""
    now = datetime.now(UTC)
    if (
        session.revoked_at is not None
        or now >= session.issued_at + timedelta(seconds=absolute_seconds)
        or now >= session.last_activity_at + timedelta(seconds=idle_seconds)
    ):
        raise InvalidCredentials
    return now


class PasswordChangeRejected(ValueError):
    """The current and new passwords do not meet the change contract."""


def logout(engine: Engine, token: str | None, *, idle_seconds: int, absolute_seconds: int) -> None:
    with Session(engine) as db, db.begin():
        _, session, now = lock_valid_session(db, token, idle_seconds=idle_seconds, absolute_seconds=absolute_seconds)
        session.revoked_at = now


def change_password(engine: Engine, token: str | None, current_password: str, new_password: str,
                    *, idle_seconds: int, absolute_seconds: int) -> None:
    with Session(engine) as db, db.begin():
        account, _, _ = lock_valid_session(db, token, idle_seconds=idle_seconds, absolute_seconds=absolute_seconds)
        if not verify_password(account.password_hash, current_password):
            raise PasswordChangeRejected("Current password is incorrect.")
        if current_password == new_password:
            raise PasswordChangeRejected("The new password must differ from the current password.")
        account.password_hash = hash_password(new_password)
        _mark_changed(account)
        revoke_account_sessions(db, account.id, datetime.now(UTC))
