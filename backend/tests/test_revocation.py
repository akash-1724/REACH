from concurrent.futures import ThreadPoolExecutor
from queue import Queue
from threading import Event
from time import monotonic, sleep

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import text
from sqlalchemy.orm import Session

from reach_api.app import create_app
from reach_api.identity import accounts, sessions
from reach_api.identity.accounts import bootstrap, provision, update_account
from reach_api.identity.credentials import InvalidCredentials
from reach_api.identity.roles import Role
from reach_api.settings import Settings

pytestmark = pytest.mark.integration
ORIGIN = "https://localhost"
HEADERS = {"Origin": ORIGIN}
ADMIN = "synthetic admin password"
PASSWORD = "synthetic volunteer password"
NEW_PASSWORD = "different synthetic volunteer password"
COOKIE = "__Host-reach_session"


@pytest.fixture
def account_db(migrated_db):
    engine, url = migrated_db
    bootstrap(engine, "demo-admin", ADMIN)
    provision(engine, "demo-admin", ADMIN, "demo-volunteer", PASSWORD, Role.VOLUNTEER)
    return engine, url


def assert_revoked(engine, *tokens):
    for token in tokens:
        with Session(engine) as db, db.begin(), pytest.raises(InvalidCredentials):
            sessions.lock_valid_session(db, token, idle_seconds=30, absolute_seconds=60)


def test_logout_revokes_only_current_cookie(account_db):
    engine, url = account_db
    old = sessions.login(engine, "demo-volunteer", PASSWORD)
    other = sessions.login(engine, "demo-volunteer", PASSWORD)
    with TestClient(create_app(Settings(database_url=url)), base_url=ORIGIN) as client:
        client.cookies.set(COOKIE, old)
        assert client.post("/api/v1/auth/logout").status_code == 403
        response = client.post("/api/v1/auth/logout", headers=HEADERS)
        assert response.status_code == 204 and "Max-Age=0" in response.headers["set-cookie"]
        client.cookies.set(COOKIE, old)
        assert client.post("/api/v1/auth/logout", headers=HEADERS).status_code == 401
    assert_revoked(engine, old)
    with Session(engine) as db, db.begin():
        sessions.lock_valid_session(db, other, idle_seconds=30, absolute_seconds=60)


def test_password_change_revokes_other_browsers(account_db):
    engine, url = account_db
    old = sessions.login(engine, "demo-volunteer", PASSWORD)
    other = sessions.login(engine, "demo-volunteer", PASSWORD)
    with TestClient(create_app(Settings(database_url=url)), base_url=ORIGIN) as client:
        client.cookies.set(COOKIE, old)
        assert client.post("/api/v1/auth/password", headers=HEADERS, json={"current_password": "wrong", "new_password": NEW_PASSWORD}).status_code == 400
        assert client.post("/api/v1/auth/password", headers=HEADERS, json={"current_password": PASSWORD, "new_password": NEW_PASSWORD}).status_code == 204
    assert_revoked(engine, old, other)
    with pytest.raises(InvalidCredentials):
        sessions.login(engine, "demo-volunteer", PASSWORD)
    assert sessions.login(engine, "demo-volunteer", NEW_PASSWORD)


@pytest.mark.parametrize("change", [{"role": Role.RESCUE_TEAM}, {"disable": True}])
def test_account_security_changes_revoke_all_sessions(account_db, change):
    engine, _ = account_db
    tokens = [sessions.login(engine, "demo-volunteer", PASSWORD) for _ in range(2)]
    update_account(engine, "demo-admin", ADMIN, "demo-volunteer", **change)
    assert_revoked(engine, *tokens)
    if change.get("disable"):
        with pytest.raises(InvalidCredentials):
            sessions.login(engine, "demo-volunteer", PASSWORD)


def test_concurrent_login_cannot_survive_account_deactivation(account_db, monkeypatch):
    engine, _ = account_db
    verifying = Event()
    release = Event()
    mutation_pid: Queue[int] = Queue()
    verify = sessions.verify_password
    lock_account = accounts.lock_account_by_name

    def hold_login(encoded, password):
        verifying.set()  # The login has locked the account row.
        assert release.wait(timeout=15)
        return verify(encoded, password)

    def capture_mutation_pid(db, username):
        if username == "demo-volunteer":
            mutation_pid.put(db.scalar(text("SELECT pg_backend_pid()")))
        return lock_account(db, username)

    monkeypatch.setattr(sessions, "verify_password", hold_login)
    monkeypatch.setattr(accounts, "lock_account_by_name", capture_mutation_pid)
    with ThreadPoolExecutor(max_workers=2) as workers:
        new_session = workers.submit(sessions.login, engine, "demo-volunteer", PASSWORD)
        try:
            assert verifying.wait(timeout=5)
            mutation = workers.submit(update_account, engine, "demo-admin", ADMIN, "demo-volunteer", disable=True)
            pid = mutation_pid.get(timeout=5)
            deadline = monotonic() + 5
            with engine.connect() as connection:
                while not connection.scalar(text("SELECT pg_blocking_pids(:pid)"), {"pid": pid}):
                    assert monotonic() < deadline, "Deactivation did not block on the account lock"
                    sleep(0.02)
        finally:
            release.set()
        token = new_session.result(timeout=5)
        mutation.result(timeout=5)
    assert_revoked(engine, token)
