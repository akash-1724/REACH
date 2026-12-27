from concurrent.futures import ThreadPoolExecutor
from threading import Barrier

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import select
from sqlalchemy.orm import Session

from reach_api.app import create_app
from reach_api.identity.accounts import AccountOperationRejected, bootstrap, provision, update_account
from reach_api.identity.credentials import InvalidCredentials, verify_password
from reach_api.identity.roles import Role
from reach_api.persistence.models import Account
from reach_api.settings import Settings

ADMIN_PASSWORD = "synthetic administrator password"
USER_PASSWORD = "synthetic volunteer password"
pytestmark = pytest.mark.integration


def test_concurrent_bootstrap_only_creates_one_admin(migrated_db):
    engine, _ = migrated_db
    start = Barrier(2)

    def create(username):
        start.wait(timeout=3)
        try:
            return bootstrap(engine, username, ADMIN_PASSWORD)
        except AccountOperationRejected:
            return None

    with ThreadPoolExecutor(max_workers=2) as executors:
        results = list(executors.map(create, ("admin-one", "admin-two")))
    assert sum(result is not None for result in results) == 1
    with Session(engine) as db:
        admin = db.scalars(select(Account)).one()
        assert admin.role == Role.ADMINISTRATOR
        assert admin.password_hash.startswith("$argon2id$")
        assert verify_password(admin.password_hash, ADMIN_PASSWORD)


def test_management_permissions_roles_and_duplicate_normalization(migrated_db):
    engine, _ = migrated_db
    bootstrap(engine, "demo-admin", ADMIN_PASSWORD)
    roles = (
        "affected_individual", "authorised_caregiver", "rescue_team", "volunteer",
        "shelter_manager", "disaster_coordinator", "administrator",
    )
    assert set(Role) == set(roles)
    ids = {
        role: provision(engine, "demo-admin", ADMIN_PASSWORD, f"demo-{role}", USER_PASSWORD, Role(role))
        for role in roles
    }
    with pytest.raises(AccountOperationRejected, match="Username already exists"):
        provision(engine, "demo-admin", ADMIN_PASSWORD, " DEMO-Volunteer ", USER_PASSWORD, Role.ADMINISTRATOR)
    with pytest.raises(InvalidCredentials):
        update_account(engine, "demo-volunteer", USER_PASSWORD, "demo-volunteer", role=Role.ADMINISTRATOR)
    with pytest.raises(InvalidCredentials):
        provision(engine, "demo-admin", USER_PASSWORD, "demo-denied", USER_PASSWORD, Role.ADMINISTRATOR)
    update_account(engine, "demo-admin", ADMIN_PASSWORD, "demo-volunteer", role=Role.RESCUE_TEAM)
    update_account(engine, "demo-admin", ADMIN_PASSWORD, "demo-volunteer", disable=True)
    with Session(engine) as db:
        result = db.get(Account, ids[Role.VOLUNTEER])
        assert result is not None and result.id == ids[Role.VOLUNTEER]
        assert result.active is False and result.role == Role.RESCUE_TEAM and result.version == 3


def test_public_api_has_no_provisioning_or_role_assignment(migrated_db):
    engine, url = migrated_db
    with TestClient(create_app(Settings(database_url=url))) as client:
        for path in ("/api/v1/auth/register", "/api/v1/auth/bootstrap", "/api/v1/accounts", "/api/v1/account/role"):
            assert client.post(path, json={"role": "administrator", "username": "public-user"}).status_code == 404
    with Session(engine) as db:
        assert db.scalar(select(Account.id)) is None
