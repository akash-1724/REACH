from concurrent.futures import ThreadPoolExecutor
from datetime import UTC, datetime, timedelta
from threading import Barrier
from urllib.parse import parse_qs, urlsplit

import httpx
import pytest
from fastapi.testclient import TestClient
from sqlalchemy import update
from sqlalchemy.orm import Session

from reach_api.app import create_app
from reach_api.identity import google_provider
from reach_api.identity.accounts import provision, update_account
from reach_api.identity.google_accounts import manage_google_link
from reach_api.identity.google_provider import GoogleIdentity
from reach_api.identity.roles import Role
from reach_api.persistence.google_auth import GoogleApproval, GoogleAttempt
from reach_api.settings import Settings
from tests.google_provider_fixture import CLIENT_ID, EMAIL as PROVIDER_EMAIL, provider_client_factory
from tests.test_sos_intake import ORIGIN, PASSWORD, sos_setup

pytestmark = pytest.mark.integration
BASE = "/api/v1/auth"
GOOGLE = BASE + "/google"
EMAIL = "google-user@synthetic.example"


def client_for(setup, **settings):
    config = dict(enable_google_sign_in=True, google_client_id="fixture-client", google_client_secret="fixture-secret")
    config.update(settings)
    return TestClient(create_app(Settings(database_url=setup["url"], followup_sweep_seconds=0, **config)),
                      base_url=ORIGIN, headers={"Origin": ORIGIN}, follow_redirects=False)


def password_sign_in(client, name):
    assert client.post(f"{BASE}/login", json={"username": name, "password": PASSWORD}).status_code == 204
    return client.get(f"{BASE}/me").json()


def start(client, operation="login"):
    return start_parameters(client, operation)["state"][0]


def start_parameters(client, operation):
    response = client.post(f"{GOOGLE}/start/{operation}", json={"password": PASSWORD} if operation == "enroll" else None)
    assert response.status_code == 200, response.text
    params = parse_qs(urlsplit(response.json()["url"]).query)
    assert params["code_challenge_method"] == ["S256"]
    assert params["scope"] == ["openid email"]
    assert params["redirect_uri"] == [ORIGIN + f"{GOOGLE}/callback"]
    assert params["nonce"][0]
    return params


def callback(client, state, **params):
    return client.get(f"{GOOGLE}/callback", params={"state": state, **params})


def link_action(setup, username, action):
    manage_google_link(setup["engine"], "sos-admin", PASSWORD, username, action,
                       email=EMAIL if action == "approve" else None)


@pytest.mark.parametrize("disabled", [{"enable_google_sign_in": False}, {"google_client_secret": None}])
def test_disabled_or_incomplete_google_preserves_password(sos_setup, disabled):
    with client_for(sos_setup, **disabled) as client:
        assert client.get(f"{GOOGLE}/availability").json() == {"available": False}
        assert client.post(f"{GOOGLE}/start/login").status_code == 404
        assert password_sign_in(client, "coord-a")["role"] == Role.DISASTER_COORDINATOR


def test_browser_binding_expiry_cancellation_and_callback_replay(sos_setup, monkeypatch, caplog):
    attempted_codes = []

    def unavailable(_config, *, code, **_):
        attempted_codes.append(code)
        raise httpx.ConnectError("private failure details")

    monkeypatch.setattr(google_provider, "exchange_identity", unavailable)
    with client_for(sos_setup) as client, client_for(sos_setup) as other:
        assert client.get(f"{GOOGLE}/availability").json() == {"available": True}
        assert client.post(f"{GOOGLE}/start/login", headers={"Origin": "https://wrong.example"}).status_code == 403
        state = start(client)
        assert callback(other, state, code="secret-code").headers["location"] == "/login?google=failed"
        assert client.get(f"{GOOGLE}/callback").headers["location"] == "/login?google=failed"
        assert callback(client, "x" * 43, code="secret-code").headers["location"] == "/login?google=failed"
        assert callback(client, state, error="access_denied").headers["location"] == "/login?google=cancelled"
        assert callback(client, state, code="secret-code").headers["location"] == "/login?google=failed"
        assert not attempted_codes
        state = start(client)
        with Session(sos_setup["engine"]) as db, db.begin():
            db.execute(update(GoogleAttempt).values(expires_at=datetime.now(UTC) - timedelta(seconds=1)))
        assert callback(client, state, code="expired-code").headers["location"] == "/login?google=failed"
        assert not attempted_codes
        state = start(client)
        assert callback(client, state, code="private-code").headers["location"] == "/login?google=failed"
        assert attempted_codes == ["private-code"]
        assert client.get(f"{BASE}/me").status_code == 401
        assert "private-code" not in caplog.text and "private failure details" not in caplog.text


def test_enrollment_requires_matching_session_identity_and_live_approval(sos_setup, monkeypatch):
    monkeypatch.setattr(google_provider, "exchange_identity",
                        lambda *args, code, **kwargs: GoogleIdentity("fixture-subject", code))
    with client_for(sos_setup) as client:
        password_sign_in(client, "coord-a")
        link_action(sos_setup, "coord-a", "approve")
        assert client.post(f"{GOOGLE}/start/enroll", json={"password": "wrong"}).status_code == 401
        state = start(client, "enroll")
        assert callback(client, state, code="other@synthetic.example").headers["location"] == "/profile?google=failed"
        state = start(client, "enroll")
        password_sign_in(client, "coord-b")
        assert callback(client, state, code=EMAIL).headers["location"] == "/profile?google=failed"
        password_sign_in(client, "coord-a")
        state = start(client, "enroll")
        link_action(sos_setup, "coord-a", "cancel")
        link_action(sos_setup, "coord-a", "approve")
        assert callback(client, state, code=EMAIL).headers["location"] == "/profile?google=failed"
        state = start(client, "enroll")
        with Session(sos_setup["engine"]) as db, db.begin():
            db.execute(update(GoogleApproval).values(expires_at=datetime.now(UTC) - timedelta(seconds=1)))
        assert callback(client, state, code=EMAIL).headers["location"] == "/profile?google=failed"
        link_action(sos_setup, "coord-a", "approve")
        assert callback(client, start(client, "enroll"), code=EMAIL).headers["location"] == "/profile?google=linked"
        link_action(sos_setup, "coord-b", "approve")
        password_sign_in(client, "coord-b")
        assert callback(client, start(client, "enroll"), code=EMAIL).headers["location"] == "/profile?google=failed"


def test_google_sign_in_preserves_all_roles_and_scope(sos_setup, monkeypatch):
    monkeypatch.setattr(google_provider, "exchange_identity",
                        lambda *args, code, **kwargs: GoogleIdentity(code, EMAIL))
    roles = {"reporter-a": Role.AFFECTED_INDIVIDUAL, "caregiver": Role.AUTHORISED_CAREGIVER,
             "volunteer": Role.VOLUNTEER, "coord-a": Role.DISASTER_COORDINATOR, "sos-admin": Role.ADMINISTRATOR}
    for role in (Role.RESCUE_TEAM, Role.SHELTER_MANAGER):
        provision(sos_setup["engine"], "sos-admin", PASSWORD, role.value, PASSWORD, role)
        roles[role.value] = role
    with client_for(sos_setup) as client:
        for name, role in roles.items():
            with_session = password_sign_in(client, name)
            assert with_session["role"] == role
            link_action(sos_setup, name, "approve")
            assert callback(client, start(client, "enroll"), code=name).headers["location"] == "/profile?google=linked"
            assert client.post(f"{BASE}/logout").status_code == 204
            assert callback(client, start(client), code=name).headers["location"] == "/dashboard"
            assert client.get(f"{BASE}/me").json() == with_session
            if name == "coord-a":
                scopes = client.get("/api/v1/verification/scopes").json()["items"]
                assert [scope["id"] for scope in scopes] == [str(sos_setup["scope_a"])]
            assert client.post(f"{BASE}/logout").status_code == 204

        assert callback(client, start(client), code="unlinked").headers["location"] == "/login?google=failed"
        update_account(sos_setup["engine"], "sos-admin", PASSWORD, "volunteer", disable=True)
        assert callback(client, start(client), code="volunteer").headers["location"] == "/login?google=failed"

        def revoke_during_exchange(*args, **kwargs):
            link_action(sos_setup, "coord-a", "revoke")
            return GoogleIdentity("coord-a", EMAIL)

        monkeypatch.setattr(google_provider, "exchange_identity", revoke_during_exchange)
        assert callback(client, start(client), code="coord-a").headers["location"] == "/login?google=failed"
        assert client.get(f"{BASE}/me").status_code == 401


def test_provider_validates_signed_claims_and_verified_address(sos_setup, monkeypatch):
    monkeypatch.setattr(google_provider, "_client", provider_client_factory())
    manage_google_link(sos_setup["engine"], "sos-admin", PASSWORD, "coord-a", "approve", email=PROVIDER_EMAIL)
    with client_for(sos_setup, google_client_id=CLIENT_ID) as client:
        password_sign_in(client, "coord-a")
        for mode in ("issuer", "audience", "extra-audience", "expiry", "nonce", "signature", "unverified", "valid"):
            params = start_parameters(client, "enroll")
            code = f"{params['nonce'][0]}.{params['code_challenge'][0]}.{mode}"
            outcome = "linked" if mode == "valid" else "failed"
            assert callback(client, params["state"][0], code=code).headers["location"] == f"/profile?google={outcome}"


def test_concurrent_enrollment_consumes_approval_once(sos_setup, monkeypatch):
    both_exchanging = Barrier(2)

    def exchange(*args, code, **kwargs):
        both_exchanging.wait(timeout=10)
        return GoogleIdentity(code, EMAIL)

    monkeypatch.setattr(google_provider, "exchange_identity", exchange)
    link_action(sos_setup, "coord-a", "approve")
    with client_for(sos_setup) as one, client_for(sos_setup) as two:
        for client in (one, two):
            password_sign_in(client, "coord-a")
        first, second = start(one, "enroll"), start(two, "enroll")
        with ThreadPoolExecutor(max_workers=2) as pool:
            futures = [pool.submit(callback, one, first, code="one"), pool.submit(callback, two, second, code="two")]
            results = [future.result(timeout=15).headers["location"] for future in futures]
        assert sorted(results) == ["/profile?google=failed", "/profile?google=linked"]
        assert one.get(f"{GOOGLE}/enrollment").json() == {"available": True, "linked": True, "approved": False}
