"""A disposable Phase 2 → Phase 3 upgrade preserves all source evidence."""

from datetime import UTC, datetime
from uuid import uuid4

import pytest
from alembic import command
from sqlalchemy import inspect, text
from sqlalchemy.orm import Session

from reach_api.coordination import snapshot
from tests.test_account_profile_migration import migration_connection


@pytest.mark.integration
def test_coordination_upgrade_and_disposable_rollback(migration_connection):
    connection, config = migration_connection
    command.upgrade(config, "0005_sos_conflict_evidence")
    ids = {key: uuid4() for key in (
        "actor", "scope", "household", "case", "report", "first", "second", "v1", "v2", "event", "need",
    )}
    statements = [
        """INSERT INTO account (id, username, password_hash, role)
           VALUES (:actor, 'fixture.coord', 'synthetic', 'disaster_coordinator')""",
        "INSERT INTO record_scope (id, name) VALUES (:scope, 'Synthetic legacy scope')",
        "INSERT INTO coordinator_scope (scope_id, user_id) VALUES (:scope, :actor)",
        "INSERT INTO household (id, scope_id) VALUES (:household, :scope)",
        "INSERT INTO incident (id, scope_id, case_version) VALUES (:case, :scope, 2)",
        """INSERT INTO source_report (id, household_id, incident_id, reporter_id)
           VALUES (:report, :household, :case, :actor)""",
        """INSERT INTO source_report_revision
           (id, report_id, report_version, actor_id, channel, is_synthetic, created_at, received_at,
            distress_description, latitude, longitude, people_count, reported_metadata)
           VALUES (:first, :report, 1, :actor, 'synthetic', true, '2020-01-01T03:00:00Z', '2020-01-01T04:00:00Z',
                   'Legacy initial report', 2, 3, 4, NULL),
                  (:second, :report, 2, :actor, 'synthetic', true, '2020-01-02T03:00:00Z', '2020-01-02T04:00:00Z',
                   'Legacy updated report', 3, 4, 5, '{"source":"synthetic migration fixture"}')""",
        """INSERT INTO intake_message
           (id, report_id, report_version, actor_id, normalized_envelope, case_id, accepted_case_version, received_at)
           VALUES (:v1, :report, 1, :actor, '{"schema_version": 1}', :case, 1, '2020-01-01T04:00:00Z'),
                  (:v2, :report, 2, :actor, '{"schema_version": 2}', :case, 2, '2020-01-02T04:00:00Z')""",
        """INSERT INTO need_snapshot (id, revision_id, category, confirmation)
           VALUES (:need, :first, 'medical_assistance', 'coordinator_verified')""",
        """INSERT INTO case_event
           (id, incident_id, actor_id, event_type, reason, report_version, case_version, conflict_evidence)
           VALUES (:event, :case, :actor, 'conflict', 'version_or_identity_conflict', 2, 1,
                   '{"categories": ["other"], "people_count": 15}')""",
    ]
    for statement in statements:
        connection.execute(text(statement), ids)
    preserved = {
        "source_report_revision": "report_version", "intake_message": "report_version", "need_snapshot": "id",
        "case_event": "id", "source_report": "id", "incident": "id",
    }

    def source_rows():
        return {
            table: connection.scalars(text(f"SELECT to_jsonb(record) FROM {table} record ORDER BY {ordering}")).all()
            for table, ordering in preserved.items()
        }

    before = source_rows()
    for _ in range(2):
        command.upgrade(config, "head")
        assert source_rows() == before
        assert {"followup_cycle_due", "followup_cycle_active_alert"} <= {
            index["name"] for index in inspect(connection).get_indexes("followup_cycle")
        }
        with Session(bind=connection) as db:
            data = snapshot(db, ids["scope"], datetime(2020, 1, 3, tzinfo=UTC))
        assert data["policy"] is None and data["last_sweep"] is None
        row = data["items"][0]
        assert row["first_received_at"] == "2020-01-01T04:00:00+00:00"
        assert row["verification"] == "reassessment" and row["verified_needs"] == ["medical_assistance"]
        assert row["urgency"] is None and row["due_at"] is None and row["history"] == []
        assert connection.scalar(text("SELECT count(*) FROM review_event")) == 0
        command.downgrade(config, "0005_sos_conflict_evidence")
        assert "review_event" not in inspect(connection).get_table_names()
        assert source_rows() == before
