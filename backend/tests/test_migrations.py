import os
from pathlib import Path

import pytest
from alembic import command
from alembic.config import Config
from pydantic import SecretStr
from sqlalchemy import inspect, select

from reach_api.persistence.database import database_engine, postgres_url
from reach_api.persistence.models import Account, BootstrapState


@pytest.mark.integration
def test_upgrade_downgrade_and_repeat_without_default_account():
    raw_url = os.getenv("REACH_TEST_DATABASE_URL")
    if not raw_url:
        pytest.skip("REACH_TEST_DATABASE_URL is not configured")
    url = postgres_url(SecretStr(raw_url))
    if not (url.database or "").startswith("reach_test_"):
        pytest.fail("migration tests require a dedicated database named reach_test_*")

    engine = database_engine(url)
    expected = {"account", "bootstrap_state", "browser_session", "identity_audit_event", "throttle_counter"}
    try:
        if inspect(engine).get_table_names():
            pytest.fail("migration tests require an empty test database")
        # Roll back the full test transaction, including PostgreSQL DDL, even on failure.
        with engine.connect() as connection:
            with connection.begin() as transaction:
                config = Config(str(Path(__file__).resolve().parents[1] / "alembic.ini"))
                config.attributes["connection"] = connection
                for _ in range(2):
                    command.upgrade(config, "head")
                    assert expected <= set(inspect(connection).get_table_names())
                    assert connection.execute(select(Account.id)).first() is None
                    assert connection.execute(select(BootstrapState.completed)).scalar_one() is False
                    command.check(config)
                    command.downgrade(config, "base")
                    assert not expected.intersection(inspect(connection).get_table_names())
                transaction.rollback()
        assert not inspect(engine).get_table_names()
    finally:
        engine.dispose()
