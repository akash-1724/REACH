from datetime import UTC, datetime, timedelta

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import select, update
from sqlalchemy.orm import Session

from reach_api.app import create_app
from reach_api.identity.accounts import bootstrap, provision, update_account
from reach_api.identity.roles import Role
from reach_api.identity.permissions import Permission, permissions_for_role
from reach_api.identity.sessions import login
from reach_api.persistence.models import BrowserSession
from reach_api.settings import Settings

pytestmark = pytest.mark.integration
ORIGIN = "https://localhost"
COOKIE = "__Host-reach_session"
CHECK = "/api/v1/account/admin-check"
ME = "/api/v1/auth/me"
ADMIN_PASSWORD = "synthetic demo administrator password"
VOLUNTEER_PASSWORD = "synthetic demo volunteer password"


def test_phase3_grants_are_reserved_for_coordinators():
    phase3 = {
        Permission.VERIFY_INFORMATION, Permission.ASSOCIATE_CASES,
        Permission.SET_PRIORITY_POLICY, Permission.CHANGE_PRIORITY,
        Permission.MANAGE_ALERTS,
    }
    for role in Role:
        grants = permissions_for_role(role)
        assert (phase3 <= grants) is (role == Role.DISASTER_COORDINATOR)
        if role != Role.DISASTER_COORDINATOR:
            assert not phase3.intersection(grants)


def test_protected_api_requires_current_grants(migrated_db):
    engine, url = migrated_db
    bootstrap(engine, "demo-admin", ADMIN_PASSWORD)
    volunteer_id = provision(engine, "demo-admin", ADMIN_PASSWORD, "demo-volunteer", VOLUNTEER_PASSWORD, Role.VOLUNTEER)
    token = login(engine, "demo-volunteer", VOLUNTEER_PASSWORD)
    with TestClient(create_app(Settings(database_url=url)), base_url=ORIGIN) as client:
        assert client.get(CHECK).status_code == client.get(ME).status_code == 401
        client.cookies.set(COOKIE, token)
        assert client.get(CHECK).status_code == 403
        response = client.get(ME)
        assert response.status_code == 200 and response.headers["cache-control"] == "no-store"
        assert response.json() == {"id": str(volunteer_id), "username": "demo-volunteer", "role": "volunteer",
                                   "permissions": ["account:change-own-password", "account:edit-self", "account:read-self"]}
        update_account(engine, "demo-admin", ADMIN_PASSWORD, "demo-volunteer", role=Role.ADMINISTRATOR)
        assert client.get(ME).status_code == 401
        client.cookies.set(COOKIE, login(engine, "demo-volunteer", VOLUNTEER_PASSWORD))
        assert client.get(CHECK).json() == {"authorized": True}
        assert {"account:admin-check", "account:list-users", "account:manage-users"} <= set(client.get(ME).json()["permissions"])
        update_account(engine, "demo-admin", ADMIN_PASSWORD, "demo-volunteer", role=Role.VOLUNTEER)
        assert client.get(CHECK).status_code == 401
        client.cookies.set(COOKIE, login(engine, "demo-volunteer", VOLUNTEER_PASSWORD))
        assert client.get(CHECK).status_code == 403
        assert client.get(ME).json()["permissions"] == ["account:change-own-password", "account:edit-self", "account:read-self"]


def test_activity_extends_idle_but_not_absolute_deadline(migrated_db):
    engine, url = migrated_db
    bootstrap(engine, "demo-admin", ADMIN_PASSWORD)
    token = login(engine, "demo-admin", ADMIN_PASSWORD)
    now = datetime.now(UTC)
    with Session(engine) as db, db.begin():
        db.execute(update(BrowserSession).values(issued_at=now - timedelta(seconds=50), last_activity_at=now - timedelta(seconds=20)))
    config = Settings(database_url=url, session_idle_seconds=30, session_absolute_seconds=60)
    with TestClient(create_app(config), base_url=ORIGIN) as client:
        client.cookies.set(COOKIE, token)
        assert client.get(ME).status_code == 200
        with Session(engine) as db, db.begin():
            row = db.scalars(select(BrowserSession)).one()
            assert row.last_activity_at >= now and row.issued_at == now - timedelta(seconds=50)
            row.issued_at = now - timedelta(seconds=70)
        assert client.get(ME).status_code == 401
