"""Synthetic Google token and key responses; no external provider traffic."""
import os
import time
from functools import partial
from urllib.parse import parse_qs

import httpx
import uvicorn
from authlib.oauth2.rfc7636 import create_s256_code_challenge
from joserfc import jwt
from joserfc.jwk import RSAKey

from reach_api.app import create_app
from reach_api.identity import google_provider
from reach_api.identity.google_accounts import manage_google_link
from reach_api.persistence.database import database_engine, postgres_url
from reach_api.settings import Settings, loopback

CLIENT_ID = "synthetic-google-client"
EMAIL = "coordinator@synthetic.example"
USERNAME = "synthetic-google-coordinator"


def provider_client_factory():
    key = RSAKey.generate_key(auto_kid=True)
    wrong_key = RSAKey.generate_key()

    def respond(request):
        if str(request.url) == google_provider.JWKS_URL and request.method == "GET":
            assert "Authorization" not in request.headers
            return httpx.Response(200, json={"keys": [key.as_dict()]})
        assert str(request.url) == google_provider.TOKEN_URL and request.method == "POST"
        data = parse_qs(request.content.decode())
        nonce, challenge, mode = data["code"][0].split(".")
        assert create_s256_code_challenge(data["code_verifier"][0]) == challenge
        assert data["grant_type"] == ["authorization_code"]
        assert data["client_id"] == [CLIENT_ID]
        assert data["redirect_uri"][0].endswith(google_provider.CALLBACK_PATH)
        now = int(time.time())
        audience = ["wrong-client", CLIENT_ID] if mode == "extra-audience" else CLIENT_ID
        claims = {
            "iss": "https://other.invalid" if mode == "issuer" else google_provider.ISSUER,
            "sub": "fixture-google-subject", "aud": "wrong-client" if mode == "audience" else audience,
            "iat": now - 120 if mode == "expiry" else now,
            "exp": now - 90 if mode == "expiry" else now + 120,
            "nonce": "wrong" if mode == "nonce" else nonce,
            "email": EMAIL, "email_verified": mode != "unverified",
        }
        if mode == "extra-audience":
            claims["azp"] = CLIENT_ID
        encoded = jwt.encode({"alg": "RS256", "kid": key.kid}, claims, wrong_key if mode == "signature" else key)
        return httpx.Response(200, json={"id_token": encoded, "access_token": "synthetic-access-token", "token_type": "Bearer"})

    return partial(google_provider._client, transport=httpx.MockTransport(respond))


def revoke_fixture_link(settings):
    engine = database_engine(postgres_url(settings.database_url))
    try:
        manage_google_link(engine, "synthetic-admin", os.environ["REACH_E2E_ADMIN_PASSWORD"], USERNAME, "revoke")
    finally:
        engine.dispose()


def main():
    import sys

    settings = Settings()
    url = postgres_url(settings.database_url)
    from tests.compose_database import isolated_service
    if not (url.database or "").startswith("reach_test_") or not (loopback(url.host or "") or isolated_service(url)):
        raise SystemExit("Synthetic Google fixture requires the disposable local database.")
    if sys.argv[1:] == ["revoke"]:
        revoke_fixture_link(settings)
        return
    if sys.argv[1:] or settings.google_client_id != CLIENT_ID:
        raise SystemExit("Invalid synthetic Google fixture configuration.")
    google_provider._client = provider_client_factory()
    uvicorn.run(create_app(settings), host=settings.bind_host, port=settings.bind_port, access_log=False,
                proxy_headers=False, server_header=False)


if __name__ == "__main__":
    main()
