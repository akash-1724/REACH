from datetime import UTC, datetime, timedelta
import re

from sqlalchemy.orm import Session

from reach_api.identity.accounts import (
    AccountOperationRejected, _authorize_operator, _lock_management,
    lock_account_by_name, revoke_account_sessions,
)
from reach_api.identity.credentials import canonical_username
from reach_api.persistence.google_auth import GoogleAccountEvent, GoogleApproval, GoogleLink


def normalize_google_email(value: str) -> str:
    email = value.strip().lower()
    if len(email) > 254 or not re.fullmatch(r"[^@\s]+@[^@\s]+\.[^@\s]+", email, re.ASCII):
        raise ValueError("Enter a valid Google email address.")
    return email


def manage_google_link(engine, operator, credential, username, action, *, email=None, minutes=30):
    username = canonical_username(username)
    if action not in {"approve", "cancel", "revoke"}:
        raise ValueError("Unknown Google account operation.")
    if action == "approve":
        email = normalize_google_email(email or "")
        if not 1 <= minutes <= 1440:
            raise ValueError("Approval must expire within 1 to 1440 minutes.")
    with Session(engine) as db, db.begin():
        _lock_management(db)
        actor = _authorize_operator(db, operator, credential)
        account = lock_account_by_name(db, username)
        if account is None:
            raise AccountOperationRejected("Account not found.")
        approval = db.get(GoogleApproval, account.id)
        link = db.get(GoogleLink, account.id)
        now = datetime.now(UTC)
        if action == "approve":
            if not account.active or link is not None:
                raise AccountOperationRejected("Approval requires an active account without a Google link.")
            if approval is not None:
                db.delete(approval)
                db.flush()
            db.add(GoogleApproval(account_id=account.id, email=email, expires_at=now + timedelta(minutes=minutes)))
        elif action == "cancel":
            if approval is None:
                raise AccountOperationRejected("No pending Google approval.")
            db.delete(approval)
        else:
            if link is None:
                raise AccountOperationRejected("No active Google link.")
            db.delete(link)
            revoke_account_sessions(db, account.id, now)
        db.add(GoogleAccountEvent(actor_id=actor.id, account_id=account.id, action=action, occurred_at=now))
