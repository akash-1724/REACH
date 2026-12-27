from datetime import UTC, datetime, timedelta
from hashlib import sha256

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import select, update
from sqlalchemy.orm import Session

from reach_api.app import create_app
from reach_api.identity.accounts import bootstrap, provision, update_account
from reach_api.identity.credentials import InvalidCredentials
from reach_api.identity.roles import Role
from reach_api.identity.sessions import lock_valid_session, login
from reach_api.persistence.models import BrowserSession
from reach_api.settings import Settings

ORIGIN = "https://localhost"
PATH = "/api/v1/auth/login"
ADMIN_PASSWORD = "synthetic admin password"
USER_PASSWORD = "synthetic user password"


@pytest.mark.integration
def test_login_cookie_digest_generic_failures_and_input_bounds(migrated_db):
    engine, url = migrated_db
    bootstrap(engine, "test-admin", ADMIN_PASSWORD)
    user_id = provision(engine, "test-admin", ADMIN_PASSWORD, "test-user", USER_PASSWORD, Role.VOLUNTEER)
    provision(engine, "test-admin", ADMIN_PASSWORD, "test-disabled", USER_PASSWORD, Role.VOLUNTEER)
    update_account(engine, "test-admin", ADMIN_PASSWORD, "test-disabled", disable=True)
    headers = {"Origin": ORIGIN}
    with TestClient(create_app(Settings(database_url=url)), base_url=ORIGIN) as client:
        for origin in (None, "https://untrusted.example"):
            response = client.post(PATH, headers={"Origin": origin} if origin else {}, json={"username": "test-user", "password": USER_PASSWORD})
            assert response.status_code == 403 and "set-cookie" not in response.headers
        for username, password in (("test-user", "wrong"), ("not-a-user", USER_PASSWORD), ("test-disabled", USER_PASSWORD)):
            response = client.post(PATH, headers=headers, json={"username": username, "password": password})
            assert response.status_code == 401 and "set-cookie" not in response.headers
            assert response.json()["error"]["code"] == "invalid_credentials"
            assert response.json()["error"]["message"] == "The username or password is incorrect."
        assert client.post(PATH, headers=headers, json={"username": "test-user", "password": "x" * 129}).status_code == 422
        assert client.post(PATH, headers=headers, json={"username": "test-user", "password": USER_PASSWORD, "role": "administrator"}).status_code == 422
        response = client.post(PATH, headers=headers, json={"username": " TEST-USER ", "password": USER_PASSWORD})
        assert response.status_code == 204 and response.content == b""
        header = response.headers["set-cookie"].lower()
        assert all(attribute in header for attribute in ("path=/", "secure", "httponly", "samesite=lax"))
        assert "domain=" not in header
        token = response.cookies["__Host-reach_session"]
    with Session(engine) as db:
        stored = db.scalars(select(BrowserSession)).one()
        assert stored.account_id == user_id
        assert stored.digest != token and stored.digest == sha256(token.encode("ascii")).hexdigest()


@pytest.mark.integration
@pytest.mark.parametrize("age,idle_age", [(70, 1), (40, 35)])
def test_expiration_deadlines_are_independent(migrated_db, age, idle_age):
    engine, _ = migrated_db
    bootstrap(engine, "test-admin", ADMIN_PASSWORD)
    token = login(engine, "test-admin", ADMIN_PASSWORD)
    with Session(engine) as db, db.begin():
        account, _, now = lock_valid_session(db, token, idle_seconds=30, absolute_seconds=60)
        assert account.username == "test-admin"
        db.execute(update(BrowserSession).values(issued_at=now - timedelta(seconds=age), last_activity_at=now - timedelta(seconds=idle_age)))
    with Session(engine) as db, db.begin(), pytest.raises(InvalidCredentials):
        lock_valid_session(db, token, idle_seconds=30, absolute_seconds=60)


def test_login_fails_closed_when_database_not_configured():
    with TestClient(create_app(Settings(database_url=None)), base_url=ORIGIN) as client:
        response = client.post(PATH, headers={"Origin": ORIGIN}, json={"username": "test-user", "password": USER_PASSWORD})
    assert response.status_code == 503 and "set-cookie" not in response.headers
