"""PostgreSQL integration coverage for the versioned account-management API.

Run with tests/run_postgres.py; migrated_db refuses non-test database names and
creates a separate schema for each test.
"""
from uuid import UUID

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import update
from sqlalchemy.orm import Session

from reach_api.app import create_app
from reach_api.identity.accounts import bootstrap, provision
from reach_api.identity.roles import Role
from reach_api.identity.sessions import login
from reach_api.persistence.models import Account
from reach_api.settings import Settings

pytestmark = pytest.mark.integration
ORIGIN = "https://localhost"
HEADERS = {"Origin": ORIGIN}
COOKIE = "__Host-reach_session"
ADMIN_PASSWORD = "synthetic administrator password"
PASSWORD = "synthetic volunteer password"
REPLACEMENT = "different synthetic volunteer password"
USERS = "/api/v1/admin/users"
PROFILE = "/api/v1/account/profile"


@pytest.fixture
def setup_accounts(migrated_db):
    engine, url = migrated_db
    admin = bootstrap(engine, "demo-admin", ADMIN_PASSWORD)
    user = provision(engine, "demo-admin", ADMIN_PASSWORD, "demo-user", PASSWORD, Role.VOLUNTEER)
    return engine, url, str(admin), str(user)


def client_for(url, token=None):
    client = TestClient(create_app(Settings(database_url=url)), base_url=ORIGIN)
    if token:
        client.cookies.set(COOKIE, token)
    return client


def account(response, status=200):
    assert response.status_code == status, response.text
    assert "no-store" in response.headers.get("cache-control", "")
    data = response.json()
    assert {"id", "username", "display_name", "role", "active", "version", "created_at", "updated_at"} <= data.keys()
    assert not {"password", "password_hash", "digest", "session"} & data.keys()
    return data


def test_authorization_for_every_admin_endpoint(setup_accounts):
    engine, url, _, user = setup_accounts
    token = login(engine, "demo-user", PASSWORD)
    requests = [("GET", USERS, None), ("GET", f"{USERS}/{user}", None),
                ("POST", USERS, {"username": "denied", "display_name": None, "role": "volunteer", "password": PASSWORD}),
                ("PATCH", f"{USERS}/{user}", {"display_name": "Denied", "version": 1}),
                ("PATCH", f"{USERS}/{user}/role", {"role": "rescue_team", "version": 1}),
                ("PATCH", f"{USERS}/{user}/status", {"active": False, "version": 1}),
                ("POST", f"{USERS}/{user}/password-reset", {"password": REPLACEMENT, "version": 1})]
    for credentials, expected in ((None, 401), (token, 403)):
        with client_for(url, credentials) as client:
            for method, path, body in requests:
                response = client.request(method, path, json=body, headers=HEADERS)
                assert response.status_code == expected, (path, response.text)
                assert PASSWORD not in response.text
    with client_for(url) as client:
        assert client.get(PROFILE).status_code == 401


def test_creation_profile_validation_versions_and_origin(setup_accounts):
    engine, url, _, user = setup_accounts
    admin = login(engine, "demo-admin", ADMIN_PASSWORD)
    user_token = login(engine, "demo-user", PASSWORD)
    with client_for(url, admin) as client:
        body = {"username": " NEW-user ", "display_name": " New Person ", "role": "volunteer", "password": PASSWORD}
        assert client.post(USERS, json=body).status_code == 403
        assert client.post(USERS, headers={"Origin": "https://evil.example"}, json=body).status_code == 403
        created_response = client.post(USERS, headers=HEADERS, json=body)
        created = account(created_response, 201)
        assert created["username"] == "new-user" and created["display_name"] == "New Person"
        assert created["active"] is True and created["created_at"] and created["updated_at"]
        assert PASSWORD not in created_response.text
        assert client.post(USERS, headers=HEADERS, json=body).status_code == 409
        assert client.post(USERS, headers=HEADERS, json={**body, "username": "another", "role": "invented"}).status_code == 422
        assert client.post(USERS, headers=HEADERS, json={**body, "username": "another", "active": False}).status_code == 422
        before = account(client.get(f"{USERS}/{user}"))
        for invalid in ("x" * 101, "bad\nname"):
            assert client.patch(f"{USERS}/{user}", headers=HEADERS, json={"display_name": invalid, "version": before["version"]}).status_code == 422
        changed = account(client.patch(f"{USERS}/{user}", headers=HEADERS, json={"display_name": "  Updated  ", "version": before["version"]}))
        assert changed["display_name"] == "Updated" and changed["version"] == before["version"] + 1
        assert changed["created_at"] == before["created_at"] and changed["updated_at"] >= before["updated_at"]
        assert client.patch(f"{USERS}/{user}", headers=HEADERS, json={"display_name": "stale", "version": before["version"]}).status_code == 409
        unchanged = account(client.patch(f"{USERS}/{user}", headers=HEADERS, json={"display_name": " Updated ", "version": changed["version"]}))
        assert unchanged == changed
        assert account(client.get(f"{USERS}/{user}"))["display_name"] == "Updated"
    with client_for(url, user_token) as client:
        assert account(client.get(PROFILE))["display_name"] == "Updated"


def test_directory_filters_literal_search_pages_and_unknown_timestamps(setup_accounts):
    engine, url, _, user = setup_accounts
    with client_for(url, login(engine, "demo-admin", ADMIN_PASSWORD)) as client:
        for name, display, role in (("page-a", "Shared % Name", "volunteer"), ("page-b", "Shared % Name", "volunteer"), ("page-c", "Shared Other", "rescue_team")):
            account(client.post(USERS, headers=HEADERS, json={"username": name, "display_name": display, "role": role, "password": PASSWORD}), 201)
        with Session(engine) as db, db.begin():
            db.execute(update(Account).where(Account.id == user).values(created_at=None, updated_at=None))
        legacy = account(client.get(f"{USERS}/{user}"))
        assert legacy["created_at"] is None and legacy["updated_at"] is None
        pages = []
        for page in (1, 2):
            response = client.get(USERS, params={"search": "%", "role": "volunteer", "active": "true", "sort": "username", "direction": "asc", "page": page, "page_size": 1})
            assert response.status_code == 200 and "no-store" in response.headers.get("cache-control", "")
            result = response.json()
            assert result["page"] == page and result["total"] == 2
            pages.extend(item["username"] for item in result["items"])
            assert PASSWORD not in response.text and "password_hash" not in response.text
        assert pages == ["page-a", "page-b"]
        for params in ({"search": "x" * 101}, {"page": 0}, {"page_size": 101}, {"sort": "password_hash"}, {"direction": "sideways"}, {"role": "invented"}):
            assert client.get(USERS, params=params).status_code == 422


def test_directory_tied_display_names_paginate_by_uuid(setup_accounts):
    engine, url, _, _ = setup_accounts
    with client_for(url, login(engine, "demo-admin", ADMIN_PASSWORD)) as client:
        created = []
        for suffix in ("a", "b", "c", "d", "e"):
            created.append(account(client.post(USERS, headers=HEADERS, json={
                "username": f"tie-{suffix}", "display_name": "Unique Tied Display",
                "role": "volunteer", "password": PASSWORD,
            }), 201))
        expected = sorted((item["id"] for item in created), key=UUID)
        for _ in range(2):
            found = []
            for page in (1, 2, 3):
                response = client.get(USERS, params={"search": "Unique Tied Display", "sort": "display_name", "direction": "asc", "page": page, "page_size": 2})
                assert response.status_code == 200, response.text
                result = response.json()
                assert result["page"] == page and result["total"] == len(expected)
                assert len(result["items"]) == (2 if page < 3 else 1)
                assert all(item["display_name"] == "Unique Tied Display" for item in result["items"])
                found.extend(item["id"] for item in result["items"])
            assert found == expected


def test_active_account_administrator_password_reset(setup_accounts):
    engine, url, _, user = setup_accounts
    old_tokens = [login(engine, "demo-user", PASSWORD) for _ in range(2)]
    for token in old_tokens:
        with client_for(url, token) as client:
            assert client.get(PROFILE).status_code == 200
    with client_for(url, login(engine, "demo-admin", ADMIN_PASSWORD)) as client:
        before = account(client.get(f"{USERS}/{user}"))
        assert before["active"] is True
        response = client.post(f"{USERS}/{user}/password-reset", headers=HEADERS, json={"password": REPLACEMENT, "version": before["version"]})
        reset = account(response)
        assert reset["active"] is True and reset["version"] == before["version"] + 1
        assert all(secret not in response.text for secret in (PASSWORD, REPLACEMENT, *old_tokens))
    for token in old_tokens:
        with client_for(url, token) as client:
            assert client.get(PROFILE).status_code == 401
    with client_for(url) as client:
        rejected = client.post("/api/v1/auth/login", headers=HEADERS, json={"username": "demo-user", "password": PASSWORD})
        assert rejected.status_code == 401 and "set-cookie" not in rejected.headers
        assert PASSWORD not in rejected.text and REPLACEMENT not in rejected.text
        authenticated = client.post("/api/v1/auth/login", headers=HEADERS, json={"username": "demo-user", "password": REPLACEMENT})
        assert authenticated.status_code == 204
        assert PASSWORD not in authenticated.text and REPLACEMENT not in authenticated.text
        assert account(client.get(PROFILE))["id"] == user


def test_self_profile_and_password_reauthentication(setup_accounts):
    engine, url, _, _ = setup_accounts
    token = login(engine, "demo-user", PASSWORD)
    other = login(engine, "demo-user", PASSWORD)
    with client_for(url, token) as client:
        before = account(client.get(PROFILE))
        for field, value in (("role", "administrator"), ("active", False), ("username", "changed")):
            assert client.patch(PROFILE, headers=HEADERS, json={"display_name": "Denied", "version": before["version"], field: value}).status_code == 422
        assert client.patch(PROFILE, json={"display_name": "Denied", "version": before["version"]}).status_code == 403
        changed = account(client.patch(PROFILE, headers=HEADERS, json={"display_name": "Self", "version": before["version"]}))
        assert changed["version"] == before["version"] + 1 and changed["role"] == before["role"]
        assert client.patch(PROFILE, headers=HEADERS, json={"display_name": "Stale", "version": before["version"]}).status_code == 409
        assert client.post("/api/v1/auth/password", headers=HEADERS, json={"current_password": "wrong", "new_password": REPLACEMENT}).status_code == 400
        assert client.get(PROFILE).status_code == 200
        assert client.post("/api/v1/auth/password", headers=HEADERS, json={"current_password": PASSWORD, "new_password": REPLACEMENT}).status_code == 204
        assert client.get(PROFILE).status_code == 401
    with client_for(url, login(engine, "demo-user", REPLACEMENT)) as client:
        after = account(client.get(PROFILE))
        assert after["version"] == changed["version"] + 1
        assert after["updated_at"] >= changed["updated_at"]
    with client_for(url, other) as client:
        assert client.get(PROFILE).status_code == 401
    assert login(engine, "demo-user", REPLACEMENT)


@pytest.mark.parametrize("role", [role.value for role in Role])
def test_role_assignments_and_revocation(setup_accounts, role):
    engine, url, _, user = setup_accounts
    old = login(engine, "demo-user", PASSWORD)
    with client_for(url, login(engine, "demo-admin", ADMIN_PASSWORD)) as client:
        before = account(client.get(f"{USERS}/{user}"))
        result = account(client.patch(f"{USERS}/{user}/role", headers=HEADERS, json={"role": role, "version": before["version"]}))
        assert result["role"] == role
        assert result["version"] == before["version"] + (role != before["role"])
    with client_for(url, old) as client:
        assert client.get(PROFILE).status_code == (200 if role == before["role"] else 401)
    with client_for(url, login(engine, "demo-user", PASSWORD)) as client:
        assert account(client.get(PROFILE))["role"] == role
        if role != "administrator":
            assert client.get(USERS).status_code == 403


def test_status_reset_and_self_protection(setup_accounts):
    engine, url, admin_id, user = setup_accounts
    token = login(engine, "demo-user", PASSWORD)
    with client_for(url, login(engine, "demo-admin", ADMIN_PASSWORD)) as client:
        admin = account(client.get(f"{USERS}/{admin_id}"))
        for suffix, body in (("role", {"role": "volunteer"}), ("status", {"active": False}), ("password-reset", {"password": REPLACEMENT})):
            method = "POST" if suffix == "password-reset" else "PATCH"
            response = client.request(method, f"{USERS}/{admin_id}/{suffix}", headers=HEADERS, json={**body, "version": admin["version"]})
            assert response.status_code == 409
        before = account(client.get(f"{USERS}/{user}"))
        assert client.patch(f"{USERS}/{user}/role", headers=HEADERS, json={"role": "bogus", "version": before["version"]}).status_code == 422
        disabled = account(client.patch(f"{USERS}/{user}/status", headers=HEADERS, json={"active": False, "version": before["version"]}))
        assert disabled["active"] is False
        reset_response = client.post(f"{USERS}/{user}/password-reset", headers=HEADERS, json={"password": REPLACEMENT, "version": disabled["version"]})
        reset = account(reset_response)
        assert REPLACEMENT not in reset_response.text and reset["active"] is False
        with client_for(url) as anonymous:
            assert anonymous.post("/api/v1/auth/login", headers=HEADERS, json={"username": "demo-user", "password": REPLACEMENT}).status_code == 401
        active = account(client.patch(f"{USERS}/{user}/status", headers=HEADERS, json={"active": True, "version": reset["version"]}))
        assert active["active"] is True
    with client_for(url, token) as client:
        assert client.get(PROFILE).status_code == 401
    assert login(engine, "demo-user", REPLACEMENT)
