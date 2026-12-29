from datetime import UTC, datetime

from sqlalchemy import select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from reach_api.identity.credentials import InvalidCredentials
from reach_api.identity.google_accounts import normalize_google_email
from reach_api.identity.google_provider import ISSUER, GoogleIdentity
from reach_api.identity.sessions import issue_session, lock_valid_session, token_digest
from reach_api.persistence.google_auth import GoogleAccountEvent, GoogleApproval, GoogleAttempt, GoogleLink
from reach_api.persistence.models import Account
from reach_api.settings import Settings


def enrollment_session(db: Session, config: Settings, token: str | None):
    return lock_valid_session(db, token, idle_seconds=config.session_idle_seconds,
                              absolute_seconds=config.session_absolute_seconds)


def complete_enrollment(engine, config: Settings, attempt: GoogleAttempt, identity: GoogleIdentity, token: str | None):
    if attempt.session_digest != token_digest(token) or identity.verified_email is None:
        raise InvalidCredentials
    try:
        email = normalize_google_email(identity.verified_email)
    except ValueError:
        raise InvalidCredentials from None
    try:
        with Session(engine) as db, db.begin():
            account, _, now = enrollment_session(db, config, token)
            approval = db.get(GoogleApproval, account.id)
            if (now >= attempt.expires_at or approval is None or approval.approval_id != attempt.approval_id
                    or now >= approval.expires_at or email != approval.email
                    or db.get(GoogleLink, account.id) is not None):
                raise InvalidCredentials
            db.add(GoogleLink(account_id=account.id, issuer=ISSUER, subject=identity.subject, linked_at=now))
            db.delete(approval)
            db.add(GoogleAccountEvent(actor_id=account.id, account_id=account.id, action="link", occurred_at=now))
    except IntegrityError as exc:
        if getattr(getattr(exc.orig, "diag", None), "constraint_name", None) != "google_link_identity":
            raise
        raise InvalidCredentials from None


def complete_sign_in(engine, attempt: GoogleAttempt, identity: GoogleIdentity, old_token: str | None) -> str:
    with Session(engine) as db, db.begin():
        account_id = db.scalar(select(GoogleLink.account_id).where(
            GoogleLink.issuer == ISSUER, GoogleLink.subject == identity.subject))
        if account_id is None:
            raise InvalidCredentials
        account = db.get(Account, account_id, with_for_update=True)
        link = db.get(GoogleLink, account_id)
        if (account is None or not account.active or link is None or link.issuer != ISSUER
                or link.subject != identity.subject or link.linked_at > attempt.started_at
                or datetime.now(UTC) >= attempt.expires_at):
            raise InvalidCredentials
        return issue_session(db, account, old_token)
