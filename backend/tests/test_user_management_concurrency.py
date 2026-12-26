"""Real PostgreSQL serialization between the account CLI service and HTTP API."""
from concurrent.futures import ThreadPoolExecutor
from threading import Event
from time import monotonic, sleep

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import select, text
from sqlalchemy.orm import Session

from reach_api.app import create_app
from reach_api.identity import accounts
from reach_api.identity.accounts import AccountConflict, bootstrap, provision, update_account
from reach_api.identity.roles import Role
from reach_api.identity.sessions import login
from reach_api.persistence.models import Account
from reach_api.settings import Settings

pytestmark = pytest.mark.integration
PASSWORD = "synthetic administrator password"
ORIGIN = "https://localhost"
USERS = "/api/v1/admin/users"


@pytest.fixture
def admins(migrated_db):
    engine, url = migrated_db
    first = bootstrap(engine, "admin-one", PASSWORD)
    second = provision(engine, "admin-one", PASSWORD, "admin-two", PASSWORD, Role.ADMINISTRATOR)
    tokens = {name: login(engine, name, PASSWORD) for name in ("admin-one", "admin-two")}
    return engine, url, first, second, tokens


def observe_wait(engine, blocker, future):
    """Observe PostgreSQL identifying our transaction as the actual blocker."""
    deadline = monotonic() + 10
    while monotonic() < deadline:
        with engine.connect() as conn:
            waiting = conn.execute(text("""
                SELECT pid FROM pg_stat_activity
                WHERE :blocker = ANY(pg_blocking_pids(pid))
                  AND wait_event_type = 'Lock'
            """), {"blocker": blocker}).first()
        if waiting:
            assert not future.done()
            return
        assert not future.done(), "contending operation completed without waiting for the management lock"
        sleep(0.05)
    pytest.fail("PostgreSQL did not observe the contender waiting on the first transaction")


def run_overlap(monkeypatch, engine, first_operation, second_operation):
    """Pause the first real operation immediately after it acquires its management lock."""
    locked, release = Event(), Event()
    blocker = []
    original = accounts._lock_management

    def pause_first(db):
        state = original(db)
        if not locked.is_set():
            blocker.append(db.connection().connection.driver_connection.info.backend_pid)
            locked.set()
            if not release.wait(15):
                raise TimeoutError("test did not release the management transaction")
        return state

    monkeypatch.setattr(accounts, "_lock_management", pause_first)
    with ThreadPoolExecutor(max_workers=2) as pool:
        first = pool.submit(first_operation)
        try:
            assert locked.wait(10), "first operation never acquired the management lock"
            second = pool.submit(second_operation)
            observe_wait(engine, blocker[0], second)
        finally:
            release.set()
        return first.result(timeout=15), second.result(timeout=15)


def patch_role(url, token, target, version=1):
    with TestClient(create_app(Settings(database_url=url)), base_url=ORIGIN) as client:
        client.cookies.set("__Host-reach_session", token)
        return client.patch(f"{USERS}/{target}/role", headers={"Origin": ORIGIN},
                            json={"role": "volunteer", "version": version})


def test_cli_demotes_api_actor_before_its_overlapping_request(admins, monkeypatch):
    engine, url, first, second, tokens = admins
    cli_result, response = run_overlap(
        monkeypatch, engine,
        lambda: update_account(engine, "admin-one", PASSWORD, "admin-two", role=Role.VOLUNTEER),
        lambda: patch_role(url, tokens["admin-two"], first),
    )
    assert cli_result is None
    assert response.status_code == 401, response.text
    with Session(engine) as db:
        one, two = db.get(Account, first), db.get(Account, second)
        assert one is not None and two is not None
        assert (one.role, one.active, one.version) == (Role.ADMINISTRATOR, True, 1)
        assert (two.role, two.active, two.version) == (Role.VOLUNTEER, True, 2)


def test_api_demotes_other_admin_and_cli_cannot_remove_last_admin(admins, monkeypatch):
    engine, url, first, second, tokens = admins

    # The CLI operator remains an administrator, but the target becomes the
    # sole remaining administrator before the CLI gets the lock.
    def cli():
        try:
            update_account(engine, "admin-two", PASSWORD, "admin-two", disable=True)
        except AccountConflict as exc:
            return str(exc)
        return None

    response, rejection = run_overlap(
        monkeypatch, engine,
        lambda: patch_role(url, tokens["admin-two"], first),
        cli,
    )
    assert response.status_code == 200, response.text
    assert rejection == "Cannot remove the last active administrator."
    with Session(engine) as db:
        one, two = db.get(Account, first), db.get(Account, second)
        assert one is not None and two is not None
        assert (one.role, one.active, one.version) == (Role.VOLUNTEER, True, 2)
        assert (two.role, two.active, two.version) == (Role.ADMINISTRATOR, True, 1)
        assert db.scalars(select(Account).where(Account.active.is_(True), Account.role == Role.ADMINISTRATOR)).one().id == second
