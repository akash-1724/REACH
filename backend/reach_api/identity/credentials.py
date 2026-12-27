import re
import secrets
from functools import cache

from argon2 import PasswordHasher
from argon2.exceptions import InvalidHashError, VerificationError

MIN_PASSWORD_LENGTH = 12
MAX_PASSWORD_LENGTH = 128
MAX_USERNAME_INPUT = 128
_USERNAME = re.compile(r"[a-z0-9._-]{3,64}\Z", re.ASCII)
_hasher = PasswordHasher()


class InvalidCredentials(ValueError):
    pass


def canonical_username(value: str) -> str:
    username = value.strip().lower()
    if len(value) > MAX_USERNAME_INPUT or not value.strip().isascii() or not _USERNAME.fullmatch(username):
        raise ValueError("Username must use 3 to 64 ASCII letters, digits, periods, underscores or hyphens.")
    return username


def hash_password(password: str) -> str:
    if not MIN_PASSWORD_LENGTH <= len(password) <= MAX_PASSWORD_LENGTH:
        raise ValueError("New password must be between 12 and 128 characters.")
    return _hasher.hash(password)


@cache
def dummy_password_hash() -> str:
    return _hasher.hash(secrets.token_urlsafe(32))


def verify_password(password_hash: str | None, password: str) -> bool:
    if not 1 <= len(password) <= MAX_PASSWORD_LENGTH:
        return False
    try:
        matches = _hasher.verify(password_hash or dummy_password_hash(), password)
    except (VerificationError, InvalidHashError):
        return False
    return password_hash is not None and matches
