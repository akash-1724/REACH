from dataclasses import dataclass

from authlib.integrations.httpx_client import OAuth2Client
from authlib.oidc.core import CodeIDToken
from joserfc import jwt
from joserfc.jwk import KeySet

from reach_api.settings import Settings

ISSUER = "https://accounts.google.com"
AUTHORIZE_URL = "https://accounts.google.com/o/oauth2/v2/auth"
TOKEN_URL = "https://oauth2.googleapis.com/token"
JWKS_URL = "https://www.googleapis.com/oauth2/v3/certs"
CALLBACK_PATH = "/api/v1/auth/google/callback"


@dataclass(frozen=True)
class GoogleIdentity:
    subject: str
    verified_email: str | None


def _client(config: Settings, **transport_options):
    return OAuth2Client(
        config.google_client_id, config.google_client_secret.get_secret_value(),
        token_endpoint_auth_method="client_secret_post", scope="openid email",
        redirect_uri=config.browser_origin + CALLBACK_PATH, code_challenge_method="S256",
        timeout=8, follow_redirects=False, **transport_options,
    )


def authorization_url(config: Settings, *, state: str, nonce: str, verifier: str) -> str:
    with _client(config) as client:
        url, _ = client.create_authorization_url(
            AUTHORIZE_URL, state=state, nonce=nonce, code_verifier=verifier, prompt="select_account",
        )
        return url


def exchange_identity(config: Settings, *, code: str, nonce: str, verifier: str) -> GoogleIdentity:
    with _client(config) as client:
        token = client.fetch_token(TOKEN_URL, grant_type="authorization_code", code=code, code_verifier=verifier)
        response = client.request("GET", JWKS_URL, withhold_token=True)
        response.raise_for_status()
        keys = KeySet.import_key_set(response.json())
        decoded = jwt.decode(token["id_token"], keys, algorithms=["RS256"])
        if decoded.claims.get("aud") not in (config.google_client_id, [config.google_client_id]):
            raise ValueError("Unexpected Google token audience.")
        claims = CodeIDToken(decoded.claims, decoded.header, {"iss": {"values": [ISSUER, "accounts.google.com"]}},
                             {"client_id": config.google_client_id, "nonce": nonce,
                              "access_token": token.get("access_token")})
        claims.validate(leeway=30)
        subject = claims["sub"]
        if not isinstance(subject, str) or not 1 <= len(subject) <= 255 or not subject.isascii():
            raise ValueError("Invalid Google subject.")
        email = claims.get("email")
        return GoogleIdentity(subject, email if claims.get("email_verified") is True and isinstance(email, str) else None)
