from datetime import UTC, datetime

import pytest
from sqlalchemy import select
from sqlalchemy.orm import Session

from reach_api.identity.accounts import AccountOperationRejected
from reach_api.identity.credentials import InvalidCredentials
from reach_api.identity.google_accounts import manage_google_link
from reach_api.identity.sessions import login, token_digest
from reach_api.persistence.google_auth import GoogleAccountEvent, GoogleApproval, GoogleLink
from reach_api.persistence.models import BrowserSession
from tests.test_sos_intake import PASSWORD, sos_setup


@pytest.mark.integration
def test_operator_google_approval_and_revocation(sos_setup):
    engine = sos_setup["engine"]
    target = sos_setup["ids"]["coord-a"]
    email = "Coordinator@synthetic.example"
    with pytest.raises(InvalidCredentials):
        manage_google_link(engine, "coord-a", PASSWORD, "coord-a", "approve", email=email)
    with pytest.raises(ValueError, match="expire"):
        manage_google_link(engine, "sos-admin", PASSWORD, "coord-a", "approve", email=email, minutes=0)

    manage_google_link(engine, "sos-admin", PASSWORD, "coord-a", "approve", email=email, minutes=1)
    with Session(engine) as db:
        approval = db.get(GoogleApproval, target)
        assert approval.email == email.lower()
        assert 0 < (approval.expires_at - datetime.now(UTC)).total_seconds() <= 60
    manage_google_link(engine, "sos-admin", PASSWORD, "coord-a", "cancel")
    with Session(engine) as db, db.begin():
        assert db.get(GoogleApproval, target) is None
        db.add(GoogleLink(account_id=target, issuer="https://accounts.google.com",
                          subject="synthetic-subject", linked_at=datetime.now(UTC)))
    with pytest.raises(AccountOperationRejected, match="without a Google link"):
        manage_google_link(engine, "sos-admin", PASSWORD, "coord-a", "approve", email=email)

    manage_google_link(engine, "sos-admin", PASSWORD, "coord-a", "revoke")
    with Session(engine) as db:
        assert db.get(GoogleLink, target) is None
        assert db.get(BrowserSession, token_digest(sos_setup["tokens"]["coord-a"])).revoked_at is not None
        assert db.get(BrowserSession, token_digest(sos_setup["tokens"]["coord-b"])).revoked_at is None
        events = db.scalars(select(GoogleAccountEvent).order_by(GoogleAccountEvent.id)).all()
        assert [(entry.action, entry.account_id) for entry in events] == [
            ("approve", target), ("cancel", target), ("revoke", target),
        ]
        assert "email" not in GoogleAccountEvent.__table__.columns
    assert login(engine, "coord-a", PASSWORD)
