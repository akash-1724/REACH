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


@pytest.mark.integration
def test_revision_metadata_round_trip_preserves_legacy_evidence(migration_connection):
    connection, config = migration_connection
    command.upgrade(config, "0003_sos_cases")
    ids = {key: uuid4() for key in ("actor", "scope", "household", "case", "report", "revision", "message", "event")}
    connection.execute(text("""
        INSERT INTO account (id, username, password_hash, role)
        VALUES (:actor, 'fixture.reporter', 'synthetic', 'affected_individual')
    """), ids)
    connection.execute(text("INSERT INTO record_scope (id, name) VALUES (:scope, 'fixture')"), ids)
    connection.execute(text("INSERT INTO household (id, scope_id) VALUES (:household, :scope)"), ids)
    connection.execute(text("INSERT INTO incident (id, scope_id) VALUES (:case, :scope)"), ids)
    connection.execute(text("""
        INSERT INTO source_report (id, household_id, incident_id, reporter_id)
        VALUES (:report, :household, :case, :actor)
    """), ids)
    connection.execute(text("""
        INSERT INTO source_report_revision
            (id, report_id, report_version, actor_id, channel, created_at, distress_description, latitude, longitude, people_count)
        VALUES (:revision, :report, 1, :actor, 'reporter', '2020-01-01T01:30:00Z', 'Legacy report', 1.5, 2.5, 3)
    """), ids)
    connection.execute(text("""
        INSERT INTO intake_message
            (id, report_id, report_version, actor_id, normalized_envelope, case_id, accepted_case_version)
        VALUES (:message, :report, 1, :actor, '{"schema_version": 1}', :case, 1)
    """), ids)
    connection.execute(text("""
        INSERT INTO case_event (id, incident_id, actor_id, event_type, report_version, case_version)
        VALUES (:event, :case, :actor, 'report_received', 1, 1)
    """), ids)
    statements = (
        "SELECT to_jsonb(r) FROM source_report_revision r",
        "SELECT to_jsonb(m) FROM intake_message m",
        "SELECT to_jsonb(e) FROM case_event e",
    )
    original, receipt, history = [connection.scalar(text(sql)) for sql in statements]
    command.upgrade(config, "0004_sos_metadata")
    assert connection.scalar(text("SELECT reported_metadata IS NULL FROM source_report_revision"))
    assert connection.scalar(text(statements[0])) == {**original, "reported_metadata": None}
    assert connection.scalar(text(statements[1])) == receipt
    assert connection.scalar(text(statements[2])) == history
    connection.execute(text("""UPDATE source_report_revision SET reported_metadata = '{"source": "synthetic fixture"}'"""))
    command.downgrade(config, "0003_sos_cases")
    assert "reported_metadata" not in {column["name"] for column in inspect(connection).get_columns("source_report_revision")}
    assert [connection.scalar(text(sql)) for sql in statements] == [original, receipt, history]
    command.upgrade(config, "0004_sos_metadata")
    assert connection.scalar(text("SELECT reported_metadata IS NULL FROM source_report_revision"))


@pytest.mark.integration
def test_conflict_evidence_round_trip_preserves_existing_events(migration_connection):
    connection, config = migration_connection
    command.upgrade(config, "0004_sos_metadata")
    ids = {key: uuid4() for key in ("actor", "scope", "case", "event", "message")}
    connection.execute(text("""
        INSERT INTO account (id, username, password_hash, role)
        VALUES (:actor, 'fixture.coordinator', 'synthetic', 'disaster_coordinator')
    """), ids)
    connection.execute(text("INSERT INTO record_scope (id, name) VALUES (:scope, 'fixture')"), ids)
    connection.execute(text("INSERT INTO incident (id, scope_id) VALUES (:case, :scope)"), ids)
    connection.execute(text("""
        INSERT INTO case_event (id, incident_id, actor_id, event_type, report_version, case_version, reason)
        VALUES (:event, :case, :actor, 'conflict', 2, 1, 'version_or_identity_conflict')
    """), ids)
    event_row = text("SELECT to_jsonb(e) FROM case_event e WHERE id = :event")
    legacy = connection.scalar(event_row, ids)

    command.upgrade(config, "head")
    assert connection.scalar(event_row, ids) == {**legacy, "conflict_evidence": None}
    connection.execute(text("""
        UPDATE case_event SET conflict_evidence = jsonb_build_object(
            'message_id', CAST(:message AS text), 'expected_case_version', 2,
            'people_count', 3, 'categories', jsonb_build_array('other'::text))
        WHERE id = :event
    """), ids)
    assert connection.scalar(event_row, ids)["conflict_evidence"] == {
        "message_id": str(ids["message"]), "expected_case_version": 2,
        "people_count": 3, "categories": ["other"],
    }
    command.downgrade(config, "0004_sos_metadata")
    assert connection.scalar(event_row, ids) == legacy
    command.upgrade(config, "head")
    assert connection.scalar(event_row, ids) == {**legacy, "conflict_evidence": None}
