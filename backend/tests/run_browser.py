"""Run the real REACH browser flow inside tests/run_postgres.py."""

import argparse
import json
import os
import secrets
import socket
import subprocess
import sys
from datetime import UTC, datetime, timedelta
from pathlib import Path
from unittest.mock import patch
from uuid import uuid4

from alembic import command
from alembic.config import Config
from fastapi.testclient import TestClient
from pydantic import SecretStr
from sqlalchemy import inspect
from sqlalchemy.orm import Session

from reach_api.app import create_app
from reach_api.settings import Settings
from reach_api.identity.accounts import bootstrap, provision
from reach_api.identity.credentials import MAX_PASSWORD_LENGTH
from reach_api.identity.google_accounts import manage_google_link
from reach_api.identity.roles import Role
from reach_api.persistence.database import database_engine, postgres_url
from reach_api.persistence.models import CoordinatorScope, RecordScope
from tests.google_provider_fixture import CLIENT_ID, EMAIL, USERNAME


def seed_sos_coordinators(engine, admin_password: str) -> dict[str, str]:
    fixtures = {
        "synthetic-coordinator": "REACH_E2E_COORDINATOR_PASSWORD",
        "synthetic-coordinator-other": "REACH_E2E_OTHER_COORDINATOR_PASSWORD",
        "synthetic-reviewer": "REACH_E2E_REVIEWER_PASSWORD",
        **{f"dialog-reviewer-{i}": f"REACH_DIALOG_PASSWORD_{i}" for i in range(4)},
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


def seed_review_reports(raw, password, username="synthetic-reviewer", *, benchmark=False):
    """Exercise real intake with a controlled service clock in the disposable DB."""
    origin = "https://localhost"
    settings = Settings(database_url=SecretStr(raw), browser_origin=origin, enable_synthetic_sos=True)
    with TestClient(create_app(settings), base_url=origin, headers={"Origin": origin}) as client:
        response = client.post("/api/v1/auth/login", json={"username": username, "password": password})
        response.raise_for_status()
        reports = []
        fixtures = [(30, 100, "Benchmark entrance")] if benchmark else [
            (30, 3, "East entrance"), (20, 4, "East gate"), (2, 1, "North entrance")]
        for minutes, people, label in fixtures:
            received = datetime.now(UTC) - timedelta(minutes=minutes)
            with patch("reach_api.http.sos.datetime") as clock:
                clock.now.return_value = received
                result = client.post("/api/v1/sos/synthetic/messages", json={
                    "schema_version": 2, "message_id": str(uuid4()), "report_id": str(uuid4()),
                    "report_version": 1, "created_at": (received - timedelta(minutes=5)).isoformat(),
                    "payload": {
                        "description": f"{label}: water across the access road. Evacuation requested.",
                        "people_count": people, "categories": ["evacuation"],
                        "location": {"confirmed": True, "latitude": 0, "longitude": 0, "label": label},
                        "metadata": {"source": "Training call", "reporter_type": "individual",
                                     "emergency_type": "Flood", "evacuation": "yes", "locality": "Training area"},
                    },
                })
                result.raise_for_status()
                reports.append(result.json()["case_id"])
        client.post("/api/v1/auth/logout").raise_for_status()
        return json.dumps(reports)


def seed_benchmark_coordinators(engine, admin_password: str) -> str:
    credentials = []
    with Session(engine) as db, db.begin():
        for name, count in (("benchmark-workload", 5), ("benchmark-other-scope", 1)):
            scope = RecordScope(name=name)
            db.add(scope)
            db.flush()
            for _ in range(count):
                username = f"benchmark-coordinator-{len(credentials) + 1}"
                password = secrets.token_urlsafe(32)
                user_id = provision(engine, "synthetic-admin", admin_password, username, password,
                                    Role.DISASTER_COORDINATOR)
                db.add(CoordinatorScope(scope_id=scope.id, user_id=user_id))
                credentials.append({"username": username, "password": password})
    return json.dumps(credentials)


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--performance", action="store_true", help="Run only the live incident benchmark")
    parser.add_argument("--grep", help="Run Chromium journeys whose titles match this pattern")
    args = parser.parse_args()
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
        fixture_env = (
            {"REACH_E2E_BENCHMARK_USERS": seed_benchmark_coordinators(engine, admin_password)}
            if args.performance else seed_sos_coordinators(engine, admin_password)
        )
        if args.performance:
            owner = json.loads(fixture_env["REACH_E2E_BENCHMARK_USERS"])[0]
            fixture_env["REACH_E2E_REVIEW_IDS"] = seed_review_reports(raw, **owner, benchmark=True)
        else:
            fixture_env["REACH_E2E_REVIEW_IDS"] = seed_review_reports(raw, fixture_env["REACH_E2E_REVIEWER_PASSWORD"])
            for i in range(4):
                fixture_env[f"REACH_DIALOG_CASES_{i}"] = seed_review_reports(
                    raw, fixture_env[f"REACH_DIALOG_PASSWORD_{i}"], f"dialog-reviewer-{i}")
            password = secrets.token_urlsafe(32)
            owner = provision(engine, "synthetic-admin", admin_password, USERNAME, password, Role.DISASTER_COORDINATOR)
            with Session(engine) as db, db.begin():
                scope = RecordScope(name="Synthetic Google district")
                db.add(scope)
                db.flush()
                db.add(CoordinatorScope(scope_id=scope.id, user_id=owner))
            manage_google_link(engine, "synthetic-admin", admin_password, USERNAME, "approve", email=EMAIL)
            fixture_env.update(REACH_E2E_GOOGLE_PASSWORD=password, REACH_ENABLE_GOOGLE_SIGN_IN="true",
                               REACH_GOOGLE_CLIENT_ID=CLIENT_ID, REACH_GOOGLE_CLIENT_SECRET="synthetic-test-client")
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
        REACH_FOLLOWUP_SWEEP_SECONDS="2" if not args.performance else "15",
        **fixture_env,
    )
    if not args.performance:
        child_env.pop("REACH_E2E_BENCHMARK_USERS", None)
    return subprocess.run(
        ["node", "node_modules/@playwright/test/cli.js", "test", *(["--grep", args.grep] if args.grep else [])],
        cwd=backend.parent / "dashboard", env=child_env,
        timeout=360 if args.performance else None,
    ).returncode


if __name__ == "__main__":
    raise SystemExit(main())
