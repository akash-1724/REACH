from ipaddress import ip_address
from urllib.parse import urlsplit

from pydantic import Field, SecretStr, model_validator
from pydantic_settings import BaseSettings, SettingsConfigDict


def loopback(host: str) -> bool:
    if host == "localhost":
        return True
    try:
        return ip_address(host).is_loopback
    except ValueError:
        return False


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_prefix="REACH_", env_file=".env")

    bind_host: str = "127.0.0.1"
    bind_port: int = Field(default=8000, ge=1, le=65535)
    browser_origin: str = "https://localhost"
    insecure_loopback: bool = False
    enable_synthetic_sos: bool = False
    enable_google_sign_in: bool = False
    google_client_id: str = ""
    google_client_secret: SecretStr | None = None
    database_url: SecretStr | None = None
    session_idle_seconds: int = Field(default=1800, ge=1, le=86400)
    session_absolute_seconds: int = Field(default=28800, ge=1, le=604800)
    followup_sweep_seconds: int = Field(default=15, ge=0, le=86400)

    @property
    def google_sign_in_configured(self) -> bool:
        secret = self.google_client_secret
        return bool(self.enable_google_sign_in and self.google_client_id.strip()
                    and secret and secret.get_secret_value().strip())

    @model_validator(mode="after")
    def validate_session_lifetimes(self) -> "Settings":
        if self.session_idle_seconds > self.session_absolute_seconds:
            raise ValueError("Session idle lifetime cannot exceed the absolute lifetime")
        return self

    @model_validator(mode="after")
    def validate_transport(self) -> "Settings":
        origin = urlsplit(self.browser_origin)
        if (
            origin.scheme not in {"https", "http"}
            or not origin.hostname
            or origin.username is not None
            or self.browser_origin != f"{origin.scheme}://{origin.netloc}"
            or any(character.isspace() for character in self.browser_origin)
        ):
            raise ValueError("Browser origin must be a single HTTP(S) origin without a path")
        _ = origin.port  # Reject malformed or out-of-range ports at startup.
        if origin.scheme == "http" and not self.insecure_loopback:
            raise ValueError("Browser origin must use HTTPS outside explicit loopback development")
        if not (loopback(origin.hostname) and loopback(self.bind_host)):
            raise ValueError("The functional milestone permits only a loopback browser origin and bind address")
        return self
