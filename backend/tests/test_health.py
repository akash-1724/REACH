import os
import socket
import subprocess
import sys
from pathlib import Path

import pytest
from fastapi.testclient import TestClient
from pydantic import SecretStr
from sqlalchemy import inspect, text

from reach_api.app import create_app
from reach_api.persistence.database import database_engine, postgres_url
from reach_api.settings import Settings


def test_database_outage_does_not_affect_liveness_or_expose_dsn():
    with socket.socket() as unavailable:
        unavailable.bind(("127.0.0.1", 0))  # Do not listen: no PostgreSQL here.
        port = unavailable.getsockname()[1]
        settings = Settings(database_url=SecretStr(f"postgresql+psycopg://test:sample-secret@127.0.0.1:{port}/reach"))
        app = create_app(settings)
        with TestClient(app) as client:
            live = client.get("/api/v1/health/live")
            ready = client.get("/api/v1/health/ready")
    assert live.status_code == 200
    assert ready.status_code == 503
    assert ready.json()["error"]["code"] == "service_unavailable"
    assert ready.json()["error"]["request_id"] == ready.headers["x-request-id"]
    assert "sample-secret" not in ready.text


@pytest.mark.integration
def test_postgres_readiness_after_documented_migration():
    raw = os.getenv("REACH_TEST_DATABASE_URL")
    if not raw:
        pytest.skip("REACH_TEST_DATABASE_URL is not configured")
    secret = SecretStr(raw)
    url = postgres_url(secret)
    if not (url.database or "").startswith("reach_test_"):
        pytest.fail("readiness tests require a dedicated database named reach_test_*")
    engine = database_engine(url)
    root = Path(__file__).resolve().parents[1]
    env = dict(os.environ, REACH_DATABASE_URL=raw)
    try:
        if inspect(engine).get_table_names():
            pytest.fail("readiness tests require an empty test database")
        with TestClient(create_app(Settings(database_url=secret))) as client:
            assert client.get("/api/v1/health/ready").status_code == 503
            try:
                subprocess.run([sys.executable, "-m", "alembic", "upgrade", "head"], cwd=root, env=env, check=True)
                response = client.get("/api/v1/health/ready")
                assert response.status_code == 200
                assert response.json() == {"status": "ready"}
            finally:
                if "alembic_version" in inspect(engine).get_table_names():
                    subprocess.run([sys.executable, "-m", "alembic", "downgrade", "base"], cwd=root, env=env, check=True)
                    with engine.begin() as connection:
                        connection.execute(text("DROP TABLE alembic_version"))
    finally:
        engine.dispose()
