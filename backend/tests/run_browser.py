"""Run the real REACH browser flow inside tests/run_postgres.py."""

import os
import secrets
import socket
import subprocess
import sys
from pathlib import Path

from alembic import command
from alembic.config import Config
from pydantic import SecretStr
from sqlalchemy import inspect
from sqlalchemy.orm import Session

from reach_api.identity.accounts import bootstrap, provision
from reach_api.identity.credentials import MAX_PASSWORD_LENGTH
from reach_api.identity.roles import Role
from reach_api.persistence.database import database_engine, postgres_url
from reach_api.persistence.models import CoordinatorScope, RecordScope


def seed_sos_coordinators(engine, admin_password: str) -> dict[str, str]:
    fixtures = {
        "synthetic-coordinator": "REACH_E2E_COORDINATOR_PASSWORD",
        "synthetic-coordinator-other": "REACH_E2E_OTHER_COORDINATOR_PASSWORD",
    }
    passwords = {}
    for username, key in fixtures.items():
        password = secrets.token_urlsafe(32)
        coordinator_id = provision(engine, "synthetic-admin", admin_password, username, password, Role.DISASTER_COORDINATOR)
        with Session(engine) as db, db.begin():
            scope = RecordScope(name=username)
            db.add(scope)
            db.flush()
            db.add(CoordinatorScope(scope_id=scope.id, user_id=coordinator_id))
        passwords[key] = password
    return passwords


def main() -> int:
    raw = os.getenv("REACH_TEST_DATABASE_URL")
    if not raw:
        raise SystemExit("Run this through tests/run_postgres.py; an isolated database is required.")
    url = postgres_url(SecretStr(raw))
    if not (url.database or "").startswith("reach_test_"):
        raise SystemExit("Browser tests require a dedicated database named reach_test_*")
    engine = database_engine(url)
    backend = Path(__file__).resolve().parents[1]
    admin_password = secrets.token_urlsafe(32)
    # Exercise browser submission at the Unicode code-point limit.
    user_password = secrets.token_urlsafe(32).ljust(MAX_PASSWORD_LENGTH, "🌊")
    try:
        if inspect(engine).get_table_names():
            raise SystemExit("Browser tests require an empty database")
        with engine.begin() as connection:
            config = Config(str(backend / "alembic.ini"))
            config.attributes["connection"] = connection
            command.upgrade(config, "head")
        bootstrap(engine, "synthetic-admin", admin_password)
        provision(engine, "synthetic-admin", admin_password, "synthetic-volunteer", user_password, Role.VOLUNTEER)
        sos_passwords = seed_sos_coordinators(engine, admin_password)
    finally:
        engine.dispose()

    with socket.socket() as api, socket.socket() as web:
        api.bind(("127.0.0.1", 0))
        web.bind(("127.0.0.1", 0))
        api_port = str(api.getsockname()[1])
        web_port = str(web.getsockname()[1])
    child_env = dict(
        os.environ,
        REACH_E2E_PYTHON=sys.executable,
        REACH_E2E_WEB_PORT=web_port,
        REACH_E2E_VOLUNTEER_PASSWORD=user_password,
        REACH_E2E_ADMIN_PASSWORD=admin_password,
        REACH_DATABASE_URL=raw,
        REACH_BIND_HOST="127.0.0.1",
        REACH_BIND_PORT=api_port,
        REACH_API_TARGET=f"http://127.0.0.1:{api_port}",
        REACH_BROWSER_ORIGIN=f"http://127.0.0.1:{web_port}",
        REACH_INSECURE_LOOPBACK="true",
        REACH_ENABLE_SYNTHETIC_SOS="true",
        **sos_passwords,
    )
    return subprocess.run(
        ["node", "node_modules/@playwright/test/cli.js", "test"],
        cwd=backend.parent / "dashboard", env=child_env,
    ).returncode


if __name__ == "__main__":
    raise SystemExit(main())
