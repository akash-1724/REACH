"""Exercise Phase 3 through FastAPI using isolated, migrated PostgreSQL schemas."""

from concurrent.futures import ThreadPoolExecutor
from copy import deepcopy
from datetime import UTC, datetime, timedelta
from threading import Barrier, Event
from uuid import UUID, uuid4

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import event, func, select, text, update
from sqlalchemy.exc import OperationalError
from sqlalchemy.orm import Session

from reach_api import followups
from reach_api.app import create_app
from reach_api.coordination import lock_scope, snapshot
from reach_api.identity.sessions import token_digest
from reach_api.persistence.coordination import FollowupCycle, ReviewEvent
from reach_api.persistence.models import (
    BrowserSession, CoordinatorScope, Incident, IntakeMessage, SourceReport, SourceReportRevision,
)
from reach_api.settings import Settings
from tests.test_sos_intake import (
    CASES, COOKIE, ORIGIN, SYNTHETIC, accepted, envelope, post, sos_setup, structured_envelope,
)

pytestmark = pytest.mark.integration
SCOPES = "/api/v1/verification/scopes"
VERIFY = "/api/v1/verification/search"
EVIDENCE = "/api/v1/verification/evidence"
ACTION = "/api/v1/verification/actions"
PRIORITY = "/api/v1/priority/search"
PREVIEW = "/api/v1/priority/preview"
POLICY = {
    "levels": [
        {"name": "High", "followup_minutes": 1, "escalation_minutes": 2},
        {"name": "Routine", "followup_minutes": 2, "escalation_minutes": 1},
    ],
    "stale_minutes": 10,
}


def browser(setup, name="coord-a", *, cadence=0):
    app = create_app(Settings(database_url=setup["url"], enable_synthetic_sos=True, followup_sweep_seconds=cadence))
    browser = TestClient(app, base_url=ORIGIN)
    if name:
        browser.cookies.set(COOKIE, setup["tokens"][name])
    return browser


def read(client, setup, path=VERIFY, **kwargs):
    result = post(client, {"scope_id": str(setup["scope_a"]), **kwargs}, path)
    assert result.status_code == 200, result.text
    assert result.headers["cache-control"] == "no-store"
    return result.json()


def prepare(client, setup, kind, **kwargs):
    return {
        "scope_id": str(setup["scope_a"]), "kind": kind, "action_id": str(uuid4()),
        "reason": "Checked synthetic report evidence", "version": read(client, setup)["version"], **kwargs,
    }


def write(client, setup, kind, **kwargs):
    payload = prepare(client, setup, kind, **kwargs)
    if kind == "policy":
        preview = post(client, payload, PREVIEW)
        assert preview.status_code == 200, preview.text
    result = post(client, payload, ACTION)
    assert result.status_code == 200, result.text
    assert result.headers["cache-control"] == "no-store"
    return result.json()


def seed_receipt(setup, report, at):
    with Session(setup["engine"]) as db, db.begin():
        db.execute(update(SourceReportRevision).where(SourceReportRevision.report_id == UUID(report["report_id"]))
                   .values(received_at=at))


def tick(setup, at):
    followups.evaluate_due(setup["engine"], at)


class FixedClock(datetime):
    value = None

    @classmethod
    def now(cls, tz=UTC):
        return cls.value.astimezone(tz)


@pytest.fixture
def clock(monkeypatch):
    FixedClock.value = datetime.now(UTC)
    monkeypatch.setattr("reach_api.http.phase3.datetime", FixedClock)
    return FixedClock


def test_roles_direct_access_revocation_and_concealment(sos_setup):
    setup = sos_setup
    scope = str(setup["scope_a"])
    with browser(setup) as coordinator, browser(setup, "coord-b") as other:
        case = accepted(post(coordinator, structured_envelope(), SYNTHETIC))["case_id"]
        outside = accepted(post(other, structured_envelope(), SYNTHETIC))["case_id"]
        allowed = coordinator.get(SCOPES)
        assert allowed.json() == {"items": [{"id": scope, "name": "scope-a"}]}
        assert allowed.headers["cache-control"] == "no-store"
        assert other.get(SCOPES).json() == {"items": [{"id": str(setup["scope_b"]), "name": "scope-b"}]}
        command = prepare(coordinator, setup, "confirm", case_id=case)
        for role in ("sos-admin", "reporter-a", "caregiver", "volunteer", None):
            expected = 401 if role is None else 403
            with browser(setup, role) as denied:
                assert denied.get(SCOPES).status_code == expected
                assert post(denied, {"scope_id": scope}, VERIFY).status_code == expected
                assert post(denied, {"scope_id": scope}, PRIORITY).status_code == expected
                assert post(denied, command, ACTION).status_code == expected
        assert coordinator.post(ACTION, json=command).status_code == 403
        assert post(other, {"scope_id": scope}, VERIFY).status_code == 404
        for action, path in (({"case_id": outside}, VERIFY), ({"case_id": outside}, EVIDENCE),
                             ({"case_id": case, "other_id": outside}, ACTION)):
            fields = {"scope_id": scope}
            if path == ACTION:
                fields = prepare(coordinator, setup, "link", **action)
            response = post(coordinator, {**fields, **action}, path)
            assert response.status_code == 404
            assert outside not in response.text
        assert post(coordinator, {"scope_id": scope, "case_id": outside}, VERIFY).json()["error"]["message"] == post(
            coordinator, {"scope_id": scope, "case_id": str(uuid4())}, VERIFY,
        ).json()["error"]["message"]
        with Session(setup["engine"]) as db, db.begin():
            db.add(CoordinatorScope(scope_id=setup["scope_b"], user_id=setup["ids"]["coord-a"]))
        assert len(coordinator.get(SCOPES).json()["items"]) == 2
        mixed = prepare(coordinator, setup, "link", case_id=case, other_id=outside)
        assert post(coordinator, mixed, ACTION).status_code == 404
        actual = post(coordinator, command, ACTION)
        assert actual.status_code == 200, actual.text
        with Session(setup["engine"]) as db, db.begin():
            db.delete(db.get(CoordinatorScope, (setup["scope_a"], setup["ids"]["coord-a"])))
        assert post(coordinator, command, ACTION).status_code == 404
        with Session(setup["engine"]) as db, db.begin():
            session = db.get(BrowserSession, token_digest(setup["tokens"]["coord-a"]))
            session.revoked_at = datetime.now(UTC)
        assert post(coordinator, command, ACTION).status_code == 401
        assert post(coordinator, {"scope_id": scope}, VERIFY).status_code == 401


def test_review_flags_provenance_and_retained_confirmation(sos_setup, clock):
    setup = sos_setup
    clock.value = datetime.now(UTC) + timedelta(seconds=10)
    started = clock.value
    older = started - timedelta(minutes=10)
    with browser(setup) as client:
        left_body, right_body = structured_envelope(), structured_envelope()
        for body in (left_body, right_body):
            body["created_at"] = older.isoformat()
        right_body["payload"]["people_count"] = 4
        right_body["payload"]["metadata"]["medical"] = "no"
        right_body["payload"]["metadata"]["mobility"] = "unknown"
        left = accepted(post(client, left_body, SYNTHETIC))
        right = accepted(post(client, right_body, SYNTHETIC))
        # Synthetic intake creates a new household per report. Put both fixture
        # observations against the same household to check comparable evidence.
        with Session(setup["engine"]) as db, db.begin():
            original = db.get(SourceReport, UUID(left["report_id"]))
            db.get(SourceReport, UUID(right["report_id"])).household_id = original.household_id
        a, b = left["case_id"], right["case_id"]
        assert read(client, setup, case_id=a)["items"][0]["stale"] is None
        assert read(client, setup, filter="pending", page_size=1)["total"] == 2
        result = read(client, setup, EVIDENCE, case_id=a)
        findings = {item["rule"]: item for item in result["items"]}
        assert {"medical_status_conflict", "people_count_mismatch", "staleness_policy_missing"} <= findings.keys()
        assert "mobility_status_conflict" not in findings
        assert findings["medical_status_conflict"]["values"] == {"current": "yes", "other": "no"}
        assert findings["medical_status_conflict"]["other_source"]["case_id"] == b
        assert findings["medical_status_conflict"]["source"]["created_at"] == older.isoformat()
        assert findings["medical_status_conflict"]["rule_version"] == 1
        write(client, setup, "policy", policy=POLICY)
        clock.value = started - timedelta(microseconds=1)
        assert read(client, setup, filter="stale")["total"] == 0
        clock.value = started
        assert read(client, setup, filter="stale")["total"] == 2
        assert read(client, setup, filter="conflicting", page_size=1, page=2)["total"] == 2
        assert read(client, setup, filter="conflicting", page_size=1, page=3)["items"] == []
        confirmed = write(client, setup, "confirm", case_id=a)
        assert confirmed["details"]["verified_needs"] == ["evacuation", "medical_assistance"]
        corrected = write(client, setup, "correct", case_id=a, needs=[])
        assert corrected["details"]["previous_confirmation_id"] == confirmed["action_id"]
        assert corrected["details"]["previous_verified_needs"] == ["evacuation", "medical_assistance"]
        deferred = write(client, setup, "defer", case_id=a)
        clarified = write(client, setup, "clarify", case_id=a, reason="How many people still need help?")
        assert clarified["details"]["pending_local_followup"] is True
        assert clarified["details"]["previous_decision_id"] == deferred["action_id"]
        row = read(client, setup, case_id=a)["items"][0]
        assert row["verification"] == "clarification" and row["verified_needs"] == []
        assert row["urgency"] is None and row["stale"] is True
        assert read(client, setup, case_id=b)["items"][0]["verified_needs"] is None
        pending = prepare(client, setup, "confirm", case_id=a)
        revision = deepcopy(left_body)
        revision.update(message_id=str(uuid4()), expected_case_version=left["case_version"], report_version=2,
                        correction_reason="Count changed", created_at=started.isoformat())
        revision["payload"]["people_count"] = 5
        accepted(post(client, revision, SYNTHETIC))
        assert post(client, pending, ACTION).status_code == 409
        reviewed = read(client, setup, case_id=a)["items"][0]
        assert reviewed["verification"] == "reassessment" and reviewed["verified_needs"] == []
        assert reviewed["report_version"] == 2 and reviewed["created_at"] == older.isoformat()
        detail = client.get(f"{CASES}/{a}").json()
        assert detail["original"]["payload"]["people_count"] == 2 and detail["current"]["payload"]["people_count"] == 5
        assert detail["can_correct"]


def test_transaction_retry_redaction_and_competing_reviewers(sos_setup, caplog):
    setup = sos_setup
    with Session(setup["engine"]) as db, db.begin():
        db.add(CoordinatorScope(scope_id=setup["scope_a"], user_id=setup["ids"]["coord-b"]))
    secret = "Private case reason: b84d54c5"
    with browser(setup) as first, browser(setup, "coord-b") as second:
        case = accepted(post(first, structured_envelope(), SYNTHETIC))["case_id"]
        command = prepare(first, setup, "confirm", case_id=case, reason=secret)
        with caplog.at_level("INFO", logger="reach.http"):
            invalid = post(first, {**command, "reason": "\0" + secret, "unknown_private_key": secret}, ACTION)
            assert invalid.status_code == 422 and secret not in invalid.text
            app_engine = first.app.state.engine

            def mark_write(connection, _cursor, statement, _parameters, _context, _executemany):
                if statement.startswith("INSERT INTO review_event"):
                    connection.info["coordination_write"] = True

            def fail_commit(connection):
                if connection.info.pop("coordination_write", False):
                    raise OperationalError("private data", [secret], RuntimeError(secret))

            event.listen(app_engine, "before_cursor_execute", mark_write)
            event.listen(app_engine, "commit", fail_commit)
            try:
                failed = post(first, command, ACTION)
                assert failed.status_code == 503 and secret not in failed.text
            finally:
                event.remove(app_engine, "commit", fail_commit)
                event.remove(app_engine, "before_cursor_execute", mark_write)
            assert read(first, setup, case_id=case)["items"][0]["verification"] == "pending"
            assert secret not in caplog.text
        rival = {**command, "action_id": str(uuid4()), "kind": "correct", "needs": []}
        barrier = Barrier(2)

        def race(client, body):
            barrier.wait(timeout=10)
            return post(client, body, ACTION)

        with ThreadPoolExecutor(max_workers=2) as pool:
            one = pool.submit(race, first, command)
            two = pool.submit(race, second, rival)
            results = [one.result(timeout=20), two.result(timeout=20)]
        assert sorted(item.status_code for item in results) == [200, 409]
        winner = next(index for index, item in enumerate(results) if item.status_code == 200)
        body = (command, rival)[winner]
        client = (first, second)[winner]
        expected = results[winner].json()
        assert post(client, body, ACTION).json() == expected
        assert post(client, {**body, "reason": "A different reason."}, ACTION).status_code == 409
        assert post((second, first)[winner], body, ACTION).status_code == 409
    with browser(setup, ("coord-a", "coord-b")[winner]) as restarted:
        assert post(restarted, body, ACTION).json() == expected
    with Session(setup["engine"]) as db:
        assert db.scalar(select(func.count()).select_from(ReviewEvent)) == 1


def test_inflight_owner_correction_invalidates_waiting_reviewer(sos_setup):
    setup = sos_setup
    with Session(setup["engine"]) as db, db.begin():
        db.add(CoordinatorScope(scope_id=setup["scope_a"], user_id=setup["ids"]["coord-b"]))
    with browser(setup) as owner, browser(setup, "coord-b") as reviewer:
        body = structured_envelope()
        saved = accepted(post(owner, body, SYNTHETIC))
        command = prepare(reviewer, setup, "confirm", case_id=saved["case_id"])
        correction = {
            **body, "message_id": str(uuid4()), "report_version": 2, "expected_case_version": saved["case_version"],
            "correction_reason": "Updated observation",
        }
        writing = Event()
        trying_review = Event()

        def hold_revision(_connection, _cursor, statement, _parameters, _context, _executemany):
            if statement.startswith("INSERT INTO source_report_revision"):
                writing.set()
                assert trying_review.wait(timeout=10)

        def requesting_scope(_connection, _cursor, statement, _parameters, _context, _executemany):
            if statement.startswith("SELECT record_scope.id") and statement.endswith("FOR UPDATE"):
                trying_review.set()

        event.listen(owner.app.state.engine, "after_cursor_execute", hold_revision)
        event.listen(reviewer.app.state.engine, "before_cursor_execute", requesting_scope)
        try:
            with ThreadPoolExecutor(max_workers=2) as pool:
                intake = pool.submit(post, owner, correction, SYNTHETIC)
                assert writing.wait(timeout=10)
                deciding = pool.submit(post, reviewer, command, ACTION)
                assert deciding.result(timeout=20).status_code == 409
                assert accepted(intake.result(timeout=20))["report_version"] == 2
        finally:
            event.remove(owner.app.state.engine, "after_cursor_execute", hold_revision)
            event.remove(reviewer.app.state.engine, "before_cursor_execute", requesting_scope)
        row = read(reviewer, setup, case_id=saved["case_id"])["items"][0]
        assert row["report_version"] == 2 and row["history"] == []
        assert row["verified_needs"] is None


def test_session_expiry_while_waiting_for_locks_and_before_commit(sos_setup, monkeypatch):
    setup = sos_setup
    with browser(setup) as client:
        intake = structured_envelope()
        source = accepted(post(client, intake, SYNTHETIC))
        prior = prepare(client, setup, "confirm", case_id=source["case_id"])
        assert post(client, prior, ACTION).status_code == 200
        new_review = prepare(client, setup, "defer", case_id=source["case_id"])
        new_intake = structured_envelope()
        correction = {
            **intake, "message_id": str(uuid4()), "report_version": 2, "expected_case_version": source["case_version"],
            "correction_reason": "A new observation from the original owner",
        }
        original_time = datetime.now(UTC)

        class AuthClock(datetime):
            value = original_time

            @classmethod
            def now(cls, tz=UTC):
                return cls.value.astimezone(tz)

        monkeypatch.setattr("reach_api.identity.sessions.datetime", AuthClock)
        expires = original_time + timedelta(hours=9)
        for path, body, advisory in (
            (ACTION, prior, False), (ACTION, new_review, False), (SYNTHETIC, intake, True), (SYNTHETIC, new_intake, False),
            (SYNTHETIC, correction, False),
        ):
            waiting = Event()

            def observing_lock(_conn, _cursor, statement, _parameters, _context, _executemany):
                if advisory and "pg_advisory_xact_lock" in statement:
                    waiting.set()
                elif not advisory and statement.startswith("SELECT record_scope.id") and statement.endswith("FOR UPDATE"):
                    waiting.set()

            event.listen(client.app.state.engine, "before_cursor_execute", observing_lock)
            try:
                with ThreadPoolExecutor(max_workers=1) as pool:
                    with Session(setup["engine"]) as db, db.begin():
                        if advisory:
                            db.execute(text("SELECT pg_advisory_xact_lock(hashtextextended(:key, 0))"),
                                       {"key": f"message:{body['message_id']}"})
                        else:
                            assert lock_scope(db, setup["scope_a"])
                        result = pool.submit(post, client, body, path)
                        assert waiting.wait(timeout=10)
                        AuthClock.value = expires
                    assert result.result(timeout=20).status_code == 401
            finally:
                AuthClock.value = original_time
                event.remove(client.app.state.engine, "before_cursor_execute", observing_lock)
        for path, body, table in ((ACTION, new_review, "review_event"), (SYNTHETIC, new_intake, "intake_message")):
            def expire_after_write(_conn, _cursor, statement, _parameters, _context, _executemany):
                if statement.startswith(f"INSERT INTO {table}"):
                    AuthClock.value = expires

            event.listen(client.app.state.engine, "after_cursor_execute", expire_after_write)
            try:
                assert post(client, body, path).status_code == 401
            finally:
                AuthClock.value = original_time
                event.remove(client.app.state.engine, "after_cursor_execute", expire_after_write)
        assert post(client, prior, ACTION).status_code == 200
        assert post(client, intake, SYNTHETIC).status_code == 200
    with Session(setup["engine"]) as db:
        assert db.get(ReviewEvent, UUID(new_review["action_id"])) is None
        assert db.get(IntakeMessage, UUID(new_intake["message_id"])) is None
        assert db.get(IntakeMessage, UUID(correction["message_id"])) is None
        assert db.scalars(select(SourceReportRevision.report_version)
                          .where(SourceReportRevision.report_id == UUID(source["report_id"]))).all() == [1]


def test_pair_decisions_flat_membership_and_concurrent_reversal(sos_setup):
    setup = sos_setup
    with browser(setup) as coordinator, browser(setup, "reporter-a") as reporter:
        payloads = [structured_envelope() for _ in range(3)]
        receipts = [accepted(post(coordinator, payload, SYNTHETIC)) for payload in payloads]
        anchor, member, third = [receipt["case_id"] for receipt in receipts]
        genuine = accepted(post(reporter, envelope(setup["household_a"])))["case_id"]
        assert post(coordinator, prepare(coordinator, setup, "candidate", case_id=anchor, other_id=genuine),
                    ACTION).status_code == 404
        pair = {"case_id": anchor, "other_id": member}
        inverse = {"case_id": member, "other_id": anchor}
        write(coordinator, setup, "candidate", **inverse)
        assert post(coordinator, prepare(coordinator, setup, "candidate", **pair), ACTION).status_code == 409
        assert read(coordinator, setup, filter="duplicates")["total"] == 2
        separate = write(coordinator, setup, "separate", **pair)
        assert separate["details"]["different_households"]
        assert read(coordinator, setup, filter="duplicates")["total"] == 0
        assert post(coordinator, prepare(coordinator, setup, "link", **pair), ACTION).status_code == 409
        assert post(coordinator, payloads[1], SYNTHETIC).json() == receipts[1]
        correction = deepcopy(payloads[1])
        correction.update(message_id=str(uuid4()), expected_case_version=receipts[1]["case_version"],
                          report_version=2, correction_reason="Corrected address")
        accepted(post(coordinator, correction, SYNTHETIC))
        write(coordinator, setup, "candidate", **pair)
        link = write(coordinator, setup, "link", **pair)
        assert read(coordinator, setup, PRIORITY, search=receipts[1]["report_id"])["items"][0]["id"] == anchor
        assert read(coordinator, setup, PRIORITY)["total"] == 3
        assert read(coordinator, setup, PRIORITY, case_id=member)["items"][0]["anchor_id"] == anchor
        assert post(coordinator, prepare(coordinator, setup, "link", **inverse), ACTION).status_code == 409
        assert post(coordinator, prepare(coordinator, setup, "link", case_id=third, other_id=anchor),
                    ACTION).status_code == 409
        write(coordinator, setup, "correct", case_id=member, needs=["evacuation"])
        reversal = prepare(coordinator, setup, "unlink", **pair)
        competing = {**reversal, "action_id": str(uuid4())}
        with ThreadPoolExecutor(max_workers=2) as pool:
            futures = [pool.submit(post, coordinator, body, ACTION) for body in (reversal, competing)]
            results = [future.result(timeout=20) for future in futures]
        assert sorted(result.status_code for result in results) == [200, 409]
        winning = next(index for index, result in enumerate(results) if result.status_code == 200)
        assert results[winning].json()["details"]["reverses_action_id"] == link["action_id"]
        assert post(coordinator, (reversal, competing)[winning], ACTION).json() == results[winning].json()
        restored = read(coordinator, setup, case_id=member)["items"][0]
        assert restored["anchor_id"] == member and restored["members"] == [member]
        assert restored["verification"] == "reassessment" and restored["verified_needs"] == ["evacuation"]
        assert post(coordinator, payloads[1], SYNTHETIC).json() == receipts[1]


def test_priority_policy_and_override_preserve_rank_and_delivery(sos_setup, clock):
    setup = sos_setup
    clock.value = datetime.now(UTC) + timedelta(seconds=30)
    started = clock.value
    with browser(setup) as client:
        first, second, future = [accepted(post(client, structured_envelope(), SYNTHETIC)) for _ in range(3)]
        a, b, invalid_case = [receipt["case_id"] for receipt in (first, second, future)]
        receipt_at = started - timedelta(seconds=15)
        seed_receipt(setup, first, receipt_at)
        seed_receipt(setup, second, receipt_at)
        seed_receipt(setup, future, started + timedelta(seconds=5))
        with Session(setup["engine"]) as db, db.begin():
            db.execute(update(SourceReportRevision).where(SourceReportRevision.report_id == UUID(first["report_id"]))
                       .values(created_at=datetime(1970, 1, 1, tzinfo=UTC)))
        assert read(client, setup, PRIORITY, filter="unranked")["total"] == 3
        assert post(client, prepare(client, setup, "urgency", case_id=a, urgency="Routine"), ACTION).status_code == 422
        body = prepare(client, setup, "policy", policy=POLICY)
        assert post(client, body, PREVIEW).json() == {"affected": 3, "overdue": 0}
        assert read(client, setup)["policy"] is None
        for invalid_policy in (
            {"levels": [{**POLICY["levels"][0], "escalation_minutes": 0}], "stale_minutes": 10},
            {"levels": [POLICY["levels"][0], {**POLICY["levels"][0], "name": "high"}], "stale_minutes": 10},
        ):
            assert post(client, {**body, "policy": invalid_policy}, ACTION).status_code == 422
        assert post(client, body, ACTION).status_code == 200
        assert post(client, {**body, "action_id": str(uuid4())}, ACTION).status_code == 409
        for case in (a, b, invalid_case):
            write(client, setup, "urgency", case_id=case, urgency="Routine")
        ranked = read(client, setup, PRIORITY)["items"]
        smaller, larger = sorted((a, b))
        assert [(row["id"], row["rank"]) for row in ranked] == [(smaller, 1), (larger, 2), (invalid_case, None)]
        assert "future_service_receipt" in ranked[-1]["flags"]
        assert ranked[-1]["waiting_since"] is None and ranked[-1]["due_at"] is None
        first_row = next(row for row in ranked if row["id"] == a)
        assert "implausible_device_time" in first_row["flags"]
        assert first_row["waiting_since"] == receipt_at.isoformat()
        assert read(client, setup, PRIORITY, search=larger)["items"][0]["rank"] == 2
        move = write(client, setup, "override", case_id=larger, position=1)
        moved = read(client, setup, PRIORITY)["items"][0]
        assert (moved["id"], moved["rank"], moved["effective_rank"]) == (larger, 2, 1)
        assert moved["blockers"] == next(row["blockers"] for row in ranked if row["id"] == larger)
        assert write(client, setup, "withdraw", case_id=larger)["details"]["withdraws_action_id"] == move["action_id"]
        write(client, setup, "override", case_id=larger, position=1)
        changed = deepcopy(POLICY)
        changed["levels"][1]["followup_minutes"] = 4
        saved = write(client, setup, "policy", policy=changed)
        assert saved["details"]["previous_policy"] == POLICY
        row = read(client, setup, PRIORITY, case_id=larger)["items"][0]
        assert row["rank"] == row["effective_rank"] == 2 and row["override_position"] is None
        assert "override_expired" in {event["kind"] for event in row["history"]}
        assert post(client, prepare(client, setup, "policy",
                                    policy={"levels": [POLICY["levels"][0]], "stale_minutes": 10}),
                    PREVIEW).status_code == 422
        for case in (a, b, invalid_case):
            write(client, setup, "urgency", case_id=case, urgency="High")
        write(client, setup, "policy", policy={"levels": [POLICY["levels"][0]], "stale_minutes": 10})
        legacy_case, legacy_report = uuid4(), uuid4()
        with Session(setup["engine"]) as db, db.begin():
            source = db.get(SourceReport, UUID(first["report_id"]))
            db.add(Incident(id=legacy_case, scope_id=setup["scope_a"]))
            db.flush()
            db.add(SourceReport(id=legacy_report, incident_id=legacy_case, household_id=source.household_id,
                                reporter_id=source.reporter_id))
            db.flush()
            db.add(SourceReportRevision(report_id=legacy_report, report_version=2, actor_id=source.reporter_id,
                                        channel="synthetic", is_synthetic=True, created_at=receipt_at,
                                        received_at=receipt_at, distress_description="Missing first receipt fixture",
                                        latitude=2, longitude=3, people_count=1))
        write(client, setup, "urgency", case_id=str(legacy_case), urgency="High")
        unknown = read(client, setup, PRIORITY, case_id=str(legacy_case))["items"][0]
        assert unknown["first_received_at"] is None and unknown["rank"] is None and unknown["due_at"] is None
        assert "missing_service_receipt" in unknown["flags"]


def test_overlapping_and_concurrent_override_receipts_record_effective_ranks(sos_setup, clock):
    setup = sos_setup
    with Session(setup["engine"]) as db, db.begin():
        db.add(CoordinatorScope(scope_id=setup["scope_a"], user_id=setup["ids"]["coord-b"]))
    with browser(setup) as first, browser(setup, "coord-b") as second:
        receipts = [accepted(post(first, structured_envelope(), SYNTHETIC)) for _ in range(3)]
        clock.value = datetime.now(UTC)
        a, b, c = sorted(receipt["case_id"] for receipt in receipts)
        for receipt in receipts:
            seed_receipt(setup, receipt, clock.value)
        write(first, setup, "policy", policy=POLICY)
        for case in (a, b, c):
            write(first, setup, "urgency", case_id=case, urgency="High")

        def assert_ranks(event, before, after):
            assert (event["details"]["previous_effective_rank"], event["details"]["effective_rank"]) == (before, after)

        assert_ranks(write(first, setup, "override", case_id=c, position=1), 3, 1)
        assert_ranks(write(first, setup, "override", case_id=b, position=1), 3, 1)
        for row in read(first, setup, PRIORITY)["items"]:
            assert read(first, setup, PRIORITY, case_id=row["id"])["items"] == [row]
        assert_ranks(write(first, setup, "override", case_id=c, position=3), 2, 3)
        assert_ranks(write(first, setup, "withdraw", case_id=b), 1, 2)
        assert_ranks(write(first, setup, "override", case_id=b, position=1), 2, 1)
        assert_ranks(write(first, setup, "withdraw", case_id=c), 3, 3)

        commands = [prepare(client, setup, "override", case_id=case, position=1)
                    for client, case in ((first, a), (second, c))]
        assert commands[0]["version"] == commands[1]["version"]
        barrier = Barrier(2)

        def submit(client, command):
            barrier.wait(timeout=10)
            return post(client, command, ACTION)

        with ThreadPoolExecutor(max_workers=2) as pool:
            futures = [pool.submit(submit, client, command) for client, command in zip((first, second), commands)]
            results = [future.result(timeout=20) for future in futures]
        assert sorted(result.status_code for result in results) == [200, 409]
        winner = next(result.json() for result in results if result.status_code == 200)
        assert_ranks(winner, 2 if winner["case_id"] == a else 3, 1)
        rows = read(first, setup, PRIORITY)["items"]
        assert rows[0]["id"] == winner["case_id"] and rows[0]["effective_rank"] == 1
        loser = next(command for command in commands if command["action_id"] != winner["action_id"])
        assert all(item["action_id"] != loser["action_id"] for row in rows for item in row["history"])


def test_due_boundary_overlapping_evaluators_and_restart(sos_setup, clock, monkeypatch):
    setup = sos_setup
    received = datetime.now(UTC) - timedelta(minutes=8)
    clock.value = received
    with browser(setup) as client:
        receipt = accepted(post(client, structured_envelope(), SYNTHETIC))
        case = receipt["case_id"]
        seed_receipt(setup, receipt, received)
        write(client, setup, "policy", policy=POLICY)
        write(client, setup, "urgency", case_id=case, urgency="Routine")
        due = received + timedelta(minutes=2)
        assert read(client, setup, PRIORITY)["items"][0]["due_at"] == due.isoformat()
        clock.value = due - timedelta(microseconds=1)
        tick(setup, clock.value)
        assert read(client, setup, PRIORITY, filter="overdue")["total"] == 0
        clock.value = due
        with ThreadPoolExecutor(max_workers=2) as pool:
            list(pool.map(lambda _: tick(setup, due), range(2)))
        observed = read(client, setup, PRIORITY, filter="overdue")
        row = observed["items"][0]
        alert = row["alert_id"]
        assert alert and observed["last_sweep"] == due.isoformat()
        assert row["alert_due_at"] == row["detected_at"] == due.isoformat()
        assert not row["acknowledged"] and not row["escalated"]
        detections = [item for item in row["history"] if item["kind"] == "alert_detected"]
        assert len(detections) == 1 and detections[0]["details"]["cycle"]["detected_at"] == due.isoformat()
        write(client, setup, "acknowledge", case_id=case, alert_id=alert)
        write(client, setup, "acknowledge", case_id=case, alert_id=alert)
        changed = deepcopy(POLICY)
        changed["levels"][1]["followup_minutes"] = 120
        write(client, setup, "policy", policy=changed)
        row = read(client, setup, PRIORITY, filter="overdue")["items"][0]
        assert row["alert_id"] == alert and row["acknowledged"] and row["due_at"] == due.isoformat()
        newer = accepted(post(client, structured_envelope(), SYNTHETIC))
        write(client, setup, "urgency", case_id=newer["case_id"], urgency="High")
    restarted = Event()
    original_evaluator = followups.evaluate_due

    def signal_sweep(engine, now=None):
        original_evaluator(engine, now)
        restarted.set()

    monkeypatch.setattr(followups, "evaluate_due", signal_sweep)
    clock.value = datetime.now(UTC)
    with browser(setup, cadence=1):
        assert restarted.wait(timeout=10)
        with Session(setup["engine"]) as db:
            result = snapshot(db, setup["scope_a"], clock.value)
            row = next(item for item in result["items"] if item["id"] == case)
            assert row["alert_id"] == alert and row["escalated"]
            assert row["scope_id"] == str(setup["scope_a"])
            assert sum(event["kind"] == "auto_escalate" for event in row["history"]) == 1
    with browser(setup) as client:
        old_waiting = row["waiting_since"]
        ordered = read(client, setup, PRIORITY)["items"]
        assert [(item["id"], item["rank"]) for item in ordered] == [(case, 2), (newer["case_id"], 1)]
        write(client, setup, "escalate", case_id=case, alert_id=alert)
        write(client, setup, "followup", case_id=case, alert_id=alert)
        row = read(client, setup, PRIORITY, case_id=case)["items"][0]
        assert row["alert_id"] is None and not row["escalated"] and not row["acknowledged"]
        assert row["alert_due_at"] is row["detected_at"] is None
        assert row["waiting_since"] == old_waiting and row["urgency"] == "Routine"
        assert row["due_at"] == (clock.value + timedelta(minutes=120)).isoformat()
        assert post(client, prepare(client, setup, "acknowledge", case_id=case, alert_id=alert), ACTION).status_code == 409
        assert client.get(f"{CASES}/{case}").json()["rescue_progress"] == "not_started"


def test_link_and_split_preserve_outstanding_source_cycles(sos_setup, clock):
    setup = sos_setup
    received = datetime.now(UTC) - timedelta(minutes=5)
    clock.value = received
    with browser(setup) as client:
        receipts = [accepted(post(client, structured_envelope(), SYNTHETIC)) for _ in range(2)]
        a, b = [receipt["case_id"] for receipt in receipts]
        for receipt in receipts:
            seed_receipt(setup, receipt, received)
        write(client, setup, "policy", policy=POLICY)
        write(client, setup, "urgency", case_id=a, urgency="High")
        write(client, setup, "urgency", case_id=b, urgency="Routine")
        clock.value = received + timedelta(minutes=3)
        tick(setup, clock.value)
        first = {row["id"]: row["alert_id"] for row in read(client, setup, PRIORITY, filter="overdue")["items"]}
        assert len(first) == len(set(first.values())) == 2
        write(client, setup, "link", case_id=a, other_id=b)
        tick(setup, clock.value)
        grouped = read(client, setup, PRIORITY, filter="overdue")
        assert grouped["total"] == 1
        group = grouped["items"][0]
        assert group["alert_id"] == first[a] and group["urgency"] is None and group["rank"] is None
        assert set(group["members"]) == {a, b}
        other = read(client, setup, PRIORITY, case_id=b)["items"][0]
        assert other["alert_id"] == first[a]
        assert group["people_count"] == other["people_count"] == 2
        assert group["verified_needs"] is other["verified_needs"] is None
        assert read(client, setup, filter="reassessment")["total"] == 2
        with Session(setup["engine"]) as db:
            assert db.scalar(select(func.count()).select_from(FollowupCycle)
                             .where(FollowupCycle.alert_anchor_id.is_not(None))) == 1
        write(client, setup, "urgency", case_id=a, urgency="High")
        assert read(client, setup, VERIFY, case_id=b)["items"][0]["urgency"] == "High"
        write(client, setup, "unlink", case_id=a, other_id=b)
        tick(setup, clock.value)
        separated = {row["id"]: row for row in read(client, setup, PRIORITY, filter="overdue")["items"]}
        assert {case: row["alert_id"] for case, row in separated.items()} == first
        assert separated[a]["urgency"] == "High" and separated[b]["urgency"] == "Routine"


def test_split_restores_ambiguous_shared_followup_and_attributes_escalation(sos_setup, clock):
    setup = sos_setup
    received = datetime.now(UTC) - timedelta(minutes=10)
    clock.value = received
    staggered = deepcopy(POLICY)
    staggered["levels"][0]["escalation_minutes"] = 10
    with browser(setup) as client:
        original = [accepted(post(client, structured_envelope(), SYNTHETIC)) for _ in range(2)]
        a, b = [receipt["case_id"] for receipt in original]
        for receipt in original:
            seed_receipt(setup, receipt, received)
        write(client, setup, "policy", policy=staggered)
        write(client, setup, "urgency", case_id=a, urgency="High")
        write(client, setup, "urgency", case_id=b, urgency="Routine")
        clock.value = received + timedelta(minutes=1)
        tick(setup, clock.value)
        clock.value = received + timedelta(minutes=2)
        tick(setup, clock.value)
        before = {row["id"]: row for row in read(client, setup, PRIORITY, filter="overdue")["items"]}
        pair = {"case_id": a, "other_id": b}
        write(client, setup, "link", **pair)
        clock.value = received + timedelta(minutes=3)
        tick(setup, clock.value)
        group = read(client, setup, PRIORITY, case_id=a)["items"][0]
        assert group["alert_id"] == before[a]["alert_id"] and group["escalated"]
        escalation = [item for item in group["history"] if item["kind"] == "auto_escalate"]
        assert [item["details"]["cycle"]["case_id"] for item in escalation] == [b]
        write(client, setup, "unlink", **pair)
        split = {row["id"]: row for row in read(client, setup, PRIORITY, filter="overdue")["items"]}
        assert not split[a]["escalated"] and split[b]["escalated"]
        write(client, setup, "link", **pair)
        write(client, setup, "urgency", case_id=a, urgency="High")
        active = read(client, setup, PRIORITY, case_id=a)["items"][0]
        followup = prepare(client, setup, "followup", case_id=a, alert_id=active["alert_id"])
        completed = post(client, followup, ACTION)
        assert completed.status_code == 200, completed.text
        assert read(client, setup, PRIORITY, filter="overdue")["total"] == 0
        reversal = write(client, setup, "unlink", **pair)
        assert reversal["details"]["shared_followup_action_id"] == followup["action_id"]
        assert len(reversal["details"]["restored_cycles"]) == 2
        split = {row["id"]: row for row in read(client, setup, PRIORITY, filter="overdue")["items"]}
        assert {case: row["alert_id"] for case, row in split.items()} == {
            case: row["alert_id"] for case, row in before.items()
        }
        assert split[a]["due_at"] == before[a]["due_at"] and split[b]["due_at"] == before[b]["due_at"]
        assert not split[a]["escalated"] and split[b]["escalated"]
        assert "shared_followup_reassessment" in split[b]["flags"]
        assert post(client, followup, ACTION).json() == completed.json()
        write(client, setup, "confirm", case_id=b)
        assert "shared_followup_reassessment" in read(client, setup, PRIORITY, case_id=b)["items"][0]["flags"]
        write(client, setup, "followup", case_id=b, alert_id=split[b]["alert_id"])
        assert "shared_followup_reassessment" not in read(client, setup, PRIORITY, case_id=b)["items"][0]["flags"]


@pytest.mark.parametrize("split_first", ["older_member", "newer_member"])
def test_repeated_group_followups_restore_oldest_unresolved_cycle(sos_setup, clock, split_first):
    setup = sos_setup
    first_received = datetime.now(UTC) - timedelta(minutes=5)
    clock.value = first_received
    slow_escalation = deepcopy(POLICY)
    slow_escalation["levels"][0]["escalation_minutes"] = 30
    with browser(setup) as client:
        receipts = sorted((accepted(post(client, structured_envelope(), SYNTHETIC)) for _ in range(3)),
                          key=lambda receipt: receipt["case_id"])
        anchor, member_b, member_c = [receipt["case_id"] for receipt in receipts]
        for receipt in receipts:
            seed_receipt(setup, receipt, first_received)
        write(client, setup, "policy", policy=slow_escalation)
        for case in (anchor, member_b, member_c):
            write(client, setup, "urgency", case_id=case, urgency="High")
        clock.value = first_received + timedelta(minutes=1)
        tick(setup, clock.value)
        original = {row["id"]: row["alert_id"] for row in read(client, setup, PRIORITY, filter="overdue")["items"]}
        write(client, setup, "link", case_id=anchor, other_id=member_b)
        write(client, setup, "urgency", case_id=anchor, urgency="High")
        first_followup = write(client, setup, "followup", case_id=anchor, alert_id=original[anchor])
        first_cycle = next(cycle for cycle in first_followup["details"]["cycles_before"] if cycle["case_id"] == anchor)

        clock.value = first_received + timedelta(minutes=2)
        tick(setup, clock.value)
        second_alert = read(client, setup, PRIORITY, case_id=anchor)["items"][0]["alert_id"]
        assert second_alert and second_alert != original[anchor]
        acknowledged = write(client, setup, "acknowledge", case_id=anchor, alert_id=second_alert)
        escalated = write(client, setup, "escalate", case_id=anchor, alert_id=second_alert)
        write(client, setup, "link", case_id=anchor, other_id=member_c)
        write(client, setup, "urgency", case_id=anchor, urgency="High")
        active = read(client, setup, PRIORITY, case_id=anchor)["items"][0]
        second_followup = write(client, setup, "followup", case_id=anchor, alert_id=active["alert_id"])
        second_cycle = next(cycle for cycle in second_followup["details"]["cycles_before"] if cycle["case_id"] == anchor)
        assert second_cycle["alert_id"] == second_alert
        assert second_cycle["acknowledged_at"] is not None and second_cycle["escalated_at"] is not None

        clock.value = first_received + timedelta(minutes=3)
        tick(setup, clock.value)
        assert read(client, setup, PRIORITY, case_id=anchor)["items"][0]["alert_id"] not in {
            original[anchor], second_alert, None,
        }
        first, last = (member_b, member_c) if split_first == "older_member" else (member_c, member_b)
        first_unlink = write(client, setup, "unlink", case_id=anchor, other_id=first)
        restored = next(cycle for cycle in first_unlink["details"]["restored_cycles"]
                        if cycle["after"]["case_id"] == anchor)
        assert restored["after"] == (first_cycle if first == member_b else second_cycle)
        second_unlink = write(client, setup, "unlink", case_id=anchor, other_id=last)
        changes_to_anchor = [cycle for cycle in second_unlink["details"]["restored_cycles"]
                             if cycle["after"]["case_id"] == anchor]
        if first == member_b:
            assert changes_to_anchor == []
        else:
            assert changes_to_anchor[0]["before"]["alert_id"] == second_alert
            assert changes_to_anchor[0]["after"] == first_cycle
        restored_rows = {row["id"]: row for row in read(client, setup, PRIORITY, filter="overdue")["items"]}
        assert {case: row["alert_id"] for case, row in restored_rows.items()} == original
        final = restored_rows[anchor]
        assert not final["acknowledged"] and not final["escalated"]
        assert {acknowledged["action_id"], escalated["action_id"]} <= {item["action_id"] for item in final["history"]}
        with Session(setup["engine"]) as db:
            cycle = db.get(FollowupCycle, UUID(anchor))
            assert str(cycle.cycle_id) == first_cycle["cycle_id"]
            assert cycle.detected_at.isoformat() == first_cycle["detected_at"]


def test_restore_future_source_cycle_does_not_inherit_newer_group_alert(sos_setup, clock):
    setup = sos_setup
    received = datetime.now(UTC) - timedelta(minutes=5)
    clock.value = received
    policy = deepcopy(POLICY)
    policy["levels"][0]["followup_minutes"] = 10
    with browser(setup) as client:
        receipts = sorted((accepted(post(client, structured_envelope(), SYNTHETIC)) for _ in range(2)),
                          key=lambda receipt: receipt["case_id"])
        a, b = [receipt["case_id"] for receipt in receipts]
        for receipt in receipts:
            seed_receipt(setup, receipt, received)
        write(client, setup, "policy", policy=policy)
        write(client, setup, "urgency", case_id=a, urgency="High")
        write(client, setup, "urgency", case_id=b, urgency="Routine")
        clock.value = received + timedelta(minutes=2, seconds=30)
        tick(setup, clock.value)
        original_b = read(client, setup, PRIORITY, case_id=b)["items"][0]["alert_id"]
        write(client, setup, "link", case_id=a, other_id=b)
        overdue = read(client, setup, PRIORITY, filter="overdue")["items"]
        assert [row["id"] for row in overdue] == [a]
        member = read(client, setup, PRIORITY, case_id=b, filter="overdue")["items"][0]
        assert read(client, setup, PRIORITY, case_id=a)["items"] == overdue
        assert {row["id"]: row for row in read(client, setup)["items"]} == {a: overdue[0], b: member}
        for row in (overdue[0], member):
            assert row["alert_id"] == original_b
            assert row["alert_due_at"] == (received + timedelta(minutes=2)).isoformat()
            assert row["detected_at"] == clock.value.isoformat()
        stale = prepare(client, setup, "acknowledge", case_id=b, alert_id=original_b)
        write(client, setup, "followup", case_id=a, alert_id=original_b)
        write(client, setup, "urgency", case_id=a, urgency="Routine")
        clock.value += timedelta(minutes=2)
        tick(setup, clock.value)
        newer = read(client, setup, PRIORITY, case_id=a)["items"][0]["alert_id"]
        assert newer and newer != original_b
        assert post(client, stale, ACTION).status_code == 409
        fresh = prepare(client, setup, "acknowledge", case_id=b, alert_id=newer)
        assert post(client, {**fresh, "alert_id": original_b}, ACTION).status_code == 409
        assert not read(client, setup, PRIORITY, case_id=b)["items"][0]["acknowledged"]
        write(client, setup, "acknowledge", case_id=a, alert_id=newer)
        write(client, setup, "escalate", case_id=a, alert_id=newer)
        split = write(client, setup, "unlink", case_id=a, other_id=b)
        change = next(item for item in split["details"]["restored_cycles"] if item["after"]["case_id"] == a)
        assert change["before"]["alert_id"] == newer
        assert change["before"]["acknowledged_at"] and change["before"]["escalated_at"]
        for key in ("alert_id", "alert_due_at", "alert_escalate_at", "detected_at", "acknowledged_at", "escalated_at"):
            assert change["after"][key] is None
        row = read(client, setup, PRIORITY, case_id=a)["items"][0]
        assert row["alert_id"] is None and not row["acknowledged"] and not row["escalated"]
        assert row["due_at"] == (received + timedelta(minutes=10)).isoformat()
        assert read(client, setup, PRIORITY, case_id=b)["items"][0]["alert_id"] == original_b
