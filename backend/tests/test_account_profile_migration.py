"""PostgreSQL-only profile migration tests using rolled-back DDL and data."""

import os
from pathlib import Path
from uuid import uuid4

import pytest
from alembic import command
from alembic.config import Config
from pydantic import SecretStr
from sqlalchemy import inspect, text
from sqlalchemy.schema import CreateSchema

from reach_api.persistence.database import database_engine, postgres_url


@pytest.fixture
def migration_connection():
    raw = os.getenv("REACH_TEST_DATABASE_URL")
    if not raw:
        pytest.skip("REACH_TEST_DATABASE_URL is not configured")
    url = postgres_url(SecretStr(raw))
    if not (url.database or "").startswith("reach_test_"):
        pytest.fail("requires a dedicated test database named reach_test_*")
    engine = database_engine(url)
    try:
        with engine.connect() as connection:
            transaction = connection.begin()
            try:
                schema = f"migration_{uuid4().hex}"
                connection.execute(CreateSchema(schema))
                connection.execute(text(f'SET LOCAL search_path TO "{schema}"'))
                config = Config(str(Path(__file__).resolve().parents[1] / "alembic.ini"))
                config.attributes["connection"] = connection
                yield connection, config
            finally:
                transaction.rollback()
    finally:
        engine.dispose()


@pytest.mark.integration
def test_fresh_upgrade_defaults_and_round_trip(migration_connection):
    connection, config = migration_connection
    command.upgrade(config, "head")
    account_id = uuid4()
    row = connection.execute(text("""
        INSERT INTO account (id, username, password_hash, role)
        VALUES (:id, 'fresh.user', 'synthetic-hash', 'volunteer')
        RETURNING display_name, created_at, modified_at, version
    """), {"id": account_id}).one()
    assert row.display_name is None
    assert row.created_at is not None and row.created_at.utcoffset().total_seconds() == 0
    assert row.modified_at == row.created_at
    assert row.version == 1

    command.downgrade(config, "0001_identity")
    assert {"display_name", "created_at", "modified_at"}.isdisjoint(
        {column["name"] for column in inspect(connection).get_columns("account")}
    )
    command.upgrade(config, "head")
    row = connection.execute(text("SELECT display_name, created_at, modified_at, version FROM account WHERE id = :id"), {"id": account_id}).one()
    assert tuple(row) == (None, None, None, 1)


@pytest.mark.integration
def test_legacy_account_and_session_survive_upgrade_and_downgrade(migration_connection):
    connection, config = migration_connection
    command.upgrade(config, "0001_identity")
    account_id = uuid4()
    connection.execute(text("""
        INSERT INTO account (id, username, password_hash, role, active, version)
        VALUES (:id, 'legacy.user', 'legacy-hash', 'administrator', false, 7)
    """), {"id": account_id})
    connection.execute(text("""
        INSERT INTO browser_session (digest, account_id, issued_at, last_activity_at)
        VALUES (:digest, :id, now(), now())
    """), {"digest": "a" * 64, "id": account_id})

    for _ in range(2):
        command.upgrade(config, "head")
        row = connection.execute(text("SELECT username, password_hash, role, active, version, display_name, created_at, modified_at FROM account WHERE id = :id"), {"id": account_id}).one()
        assert tuple(row) == ("legacy.user", "legacy-hash", "administrator", False, 7, None, None, None)
        session = connection.execute(text("SELECT account_id, revoked_at FROM browser_session WHERE digest = :digest"), {"digest": "a" * 64}).one()
        assert tuple(session) == (account_id, None)
        connection.execute(text("UPDATE account SET display_name = 'Synthetic', modified_at = now() WHERE id = :id"), {"id": account_id})
        command.downgrade(config, "0001_identity")
