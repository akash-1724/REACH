"""Disposable PostgreSQL migration round trip for SOS records."""
from uuid import uuid4

import pytest
from alembic import command
from sqlalchemy import inspect, text
from sqlalchemy.exc import IntegrityError

from tests.test_account_profile_migration import migration_connection


@pytest.mark.integration
def test_sos_upgrade_downgrade_and_reupgrade(migration_connection):
    connection, config = migration_connection
    command.upgrade(config, '0002_account_profile')
    actor = uuid4()
    connection.execute(text("INSERT INTO account (id, username, password_hash, role) VALUES (:id, 'fixture.reporter', 'synthetic', 'affected_individual')"), {'id': actor})
    command.upgrade(config, 'head')
    scope, household = uuid4(), uuid4()
    connection.execute(text('INSERT INTO record_scope (id, name) VALUES (:id, :name)'), {'id': scope, 'name': 'synthetic'})
    connection.execute(text('INSERT INTO household (id, scope_id) VALUES (:id, :scope)'), {'id': household, 'scope': scope})
    connection.execute(text('INSERT INTO household_member (household_id, user_id) VALUES (:household, :actor)'), {'household': household, 'actor': actor})
    with pytest.raises(IntegrityError), connection.begin_nested():
        connection.execute(text('INSERT INTO household_member (household_id, user_id) VALUES (:household, :actor)'), {'household': household, 'actor': actor})
    with pytest.raises(IntegrityError), connection.begin_nested():
        connection.execute(text('INSERT INTO household (id, scope_id) VALUES (:id, :scope)'), {'id': uuid4(), 'scope': uuid4()})
    command.downgrade(config, '0002_account_profile')
    assert 'household' not in inspect(connection).get_table_names()
    assert connection.scalar(text('SELECT username FROM account WHERE id = :id'), {'id': actor}) == 'fixture.reporter'
    command.upgrade(config, 'head')
    assert connection.scalar(text('SELECT count(*) FROM household')) == 0
    assert connection.scalar(text('SELECT count(*) FROM account WHERE id = :id'), {'id': actor}) == 1
