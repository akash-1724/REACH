from uuid import uuid4

import pytest
from alembic import command
from sqlalchemy import inspect, text

from tests.test_account_profile_migration import migration_connection


@pytest.mark.integration
def test_google_migration_preserves_existing_identity_rows(migration_connection):
    connection, config = migration_connection
    command.upgrade(config, "0007_policy_preview")
    ids = {"account": uuid4(), "scope": uuid4()}
    for statement in (
        """INSERT INTO account (id, username, password_hash, role)
           VALUES (:account, 'fixture.coord', 'synthetic', 'disaster_coordinator')""",
        "INSERT INTO record_scope (id, name) VALUES (:scope, 'Fixture district')",
        "INSERT INTO coordinator_scope (scope_id, user_id) VALUES (:scope, :account)",
        """INSERT INTO browser_session (digest, account_id, issued_at, last_activity_at)
           VALUES (repeat('a', 64), :account, now(), now())""",
    ):
        connection.execute(text(statement), ids)

    def identity_rows():
        return [
            connection.execute(text(f"SELECT * FROM {table}")).all()
            for table in ("account", "record_scope", "coordinator_scope", "browser_session")
        ]

    before = identity_rows()
    command.upgrade(config, "head")
    tables = {"google_approval", "google_link", "google_attempt", "google_account_event"}
    assert tables <= set(inspect(connection).get_table_names())
    assert identity_rows() == before
    command.downgrade(config, "0007_policy_preview")
    assert tables.isdisjoint(inspect(connection).get_table_names())
    assert identity_rows() == before
