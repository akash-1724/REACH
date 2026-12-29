"""PostgreSQL integration tests for SOS intake and scoped case reads.

Requires REACH_TEST_DATABASE_URL; conftest creates an isolated migrated schema.
"""
from concurrent.futures import ThreadPoolExecutor
from copy import deepcopy
from datetime import UTC, datetime, timedelta
from json import dumps
from pathlib import Path
from uuid import UUID, uuid4

import pytest
from alembic import command
from alembic.config import Config
from fastapi.testclient import TestClient
from pydantic import SecretStr
from sqlalchemy import event, func, select
from sqlalchemy.exc import OperationalError
from sqlalchemy.orm import Session

from reach_api.app import create_app
from reach_api.identity.accounts import bootstrap, provision
from reach_api.identity.roles import Role
from reach_api.identity.sessions import login
from reach_api.persistence.models import (
    CaseEvent, CoordinatorScope, Household, HouseholdMember, Incident,
    IntakeMessage, NeedSnapshot, RecordScope, SourceReport, SourceReportRevision,
)
from reach_api.settings import Settings

pytestmark = pytest.mark.integration
ORIGIN = "https://localhost"
HEADERS = {"Origin": ORIGIN}
COOKIE = "__Host-reach_session"
PASSWORD = "synthetic test password"
MESSAGES = "/api/v1/sos/messages"
SYNTHETIC = "/api/v1/sos/synthetic/messages"
CASES = "/api/v1/incidents"
SEARCH = f"{CASES}/search"


def bind_scope(engine, *, scope_name: str, reporter_id: UUID, coordinator_id: UUID) -> tuple[UUID, UUID]:
    """Commit a scope, household, reporter membership and coordinator grant; return their IDs."""
    scope_id, household_id = uuid4(), uuid4()
    with Session(engine) as db, db.begin():
        db.add(RecordScope(id=scope_id, name=scope_name))
        db.flush()
        db.add(Household(id=household_id, scope_id=scope_id, label="Test household"))
        db.flush()
        db.add_all([HouseholdMember(household_id=household_id, user_id=reporter_id),
                    CoordinatorScope(scope_id=scope_id, user_id=coordinator_id)])
    return scope_id, household_id


@pytest.fixture
def sos_setup(migrated_db):
    engine, url = migrated_db
    bootstrap(engine, "sos-admin", PASSWORD)
    roles = {"reporter-a": Role.AFFECTED_INDIVIDUAL, "reporter-b": Role.AFFECTED_INDIVIDUAL,
             "coord-a": Role.DISASTER_COORDINATOR, "coord-b": Role.DISASTER_COORDINATOR,
             "caregiver": Role.AUTHORISED_CAREGIVER, "volunteer": Role.VOLUNTEER}
    ids = {name: provision(engine, "sos-admin", PASSWORD, name, PASSWORD, role)
           for name, role in roles.items()}
    scope_a, household_a = bind_scope(engine, scope_name="scope-a", reporter_id=ids["reporter-a"], coordinator_id=ids["coord-a"])
    scope_b, household_b = bind_scope(engine, scope_name="scope-b", reporter_id=ids["reporter-b"], coordinator_id=ids["coord-b"])
    tokens = {name: login(engine, name, PASSWORD) for name in (*roles, "sos-admin")}
    return {"engine": engine, "url": url, "ids": ids, "tokens": tokens,
            "scope_a": scope_a, "scope_b": scope_b, "household_a": household_a, "household_b": household_b}


def client_for(setup, name=None, *, synthetic=False):
    client = TestClient(create_app(Settings(database_url=setup["url"], enable_synthetic_sos=synthetic)), base_url=ORIGIN)
    if name is not None:
        client.cookies.set(COOKIE, setup["tokens"][name])
    return client


def envelope(household_id):
    return {"schema_version": 1, "message_id": str(uuid4()), "report_id": str(uuid4()),
            "household_id": str(household_id) if household_id else None,
            "report_version": 1, "expected_case_version": None, "created_at": "2020-01-02T03:04:05Z",
            "payload": {"description": "Synthetic flood assistance", "categories": ["medical_assistance", "evacuation"],
                        "people_count": 2, "location": {"latitude": 1.5, "longitude": 2.5, "confirmed": True},
                         "household_label": "Synthetic household", "contact": "synthetic contact"}}


def structured_envelope():
    body = envelope(None)
    body["schema_version"] = 2
    body["payload"]["metadata"] = {
        "reporter_name": "Test caregiver", "reporter_type": "caregiver", "source": "Original telephone call",
        "relationship": "unknown", "emergency_type": "Flood", "hazards": "Standing water",
        "address": "18 Test Road", "locality": "Test Bay", "landmark": "Marker 25%_A",
        "accuracy_m": 0, "medical": "yes", "mobility": "no", "evacuation": "yes",
        "accessible_transport": "unknown", "shelter": "unknown", "support_notes": "Reported support",
    }
    return body


def counts(engine):
    with Session(engine) as db:
        return tuple(db.scalar(select(func.count()).select_from(model)) for model in
                     (Household, Incident, SourceReport, SourceReportRevision, IntakeMessage, NeedSnapshot, CaseEvent))


def test_phase3_live_scope_and_case_checks(sos_setup):
    from reach_api.http.phase3_access import require_case, require_scope
    from reach_api.identity.permissions import Permission, read_principal
    from reach_api.http.errors import ApiProblem

    setup = sos_setup
    case_id = None
    with client_for(setup, "coord-a", synthetic=True) as client:
        case_id = accepted(post(client, structured_envelope(), SYNTHETIC))["case_id"]
    principal_a = read_principal(setup["engine"], setup["tokens"]["coord-a"],
                                 idle_seconds=900, absolute_seconds=28800)
    principal_b = read_principal(setup["engine"], setup["tokens"]["coord-b"],
                                 idle_seconds=900, absolute_seconds=28800)
    with Session(setup["engine"]) as db, db.begin():
        assert require_case(db, principal_a, UUID(case_id), Permission.VERIFY_INFORMATION).id == UUID(case_id)
        require_scope(db, principal_a, setup["scope_a"], Permission.MANAGE_ALERTS)
        for principal, scope in ((principal_b, setup["scope_a"]), (principal_a, setup["scope_b"])):
            with pytest.raises(ApiProblem) as error:
                require_scope(db, principal, scope, Permission.ASSOCIATE_CASES)
            assert error.value.status == 404
        with pytest.raises(ApiProblem) as error:
            require_case(db, principal_b, UUID(case_id), Permission.CHANGE_PRIORITY)
        assert error.value.status == 404


def post(client, body, path=MESSAGES):
    return client.post(path, json=body, headers=HEADERS)


def accepted(response):
    assert response.status_code == 201, response.text
    result = response.json()
    assert {"message_id", "report_id", "report_version", "case_id", "case_version", "received_at"} <= result.keys()
    assert "no-store" in response.headers.get("cache-control", "")
    return result


def test_intake_replay_restart_and_distinct_reports(sos_setup):
    setup = sos_setup
    first = envelope(setup["household_a"])
    with client_for(setup, "reporter-a") as client:
        receipt = accepted(post(client, first))
        assert receipt["message_id"] == first["message_id"] and receipt["report_id"] == first["report_id"]
        replay = post(client, first)
        assert replay.status_code == 200 and replay.json() == receipt
        second = accepted(post(client, envelope(setup["household_a"])))
        assert second["case_id"] != receipt["case_id"] and second["report_id"] != receipt["report_id"]
    with client_for(setup, "reporter-a") as restarted:
        response = restarted.get(f'{MESSAGES}/{first["message_id"]}/receipt')
        assert response.status_code == 200 and response.json() == receipt
    with Session(setup["engine"]) as db:
        rev = db.scalar(select(SourceReportRevision).where(SourceReportRevision.report_id == UUID(first["report_id"])))
        assert rev is not None
        assert rev.actor_id == setup["ids"]["reporter-a"] and not rev.is_synthetic
        assert rev.created_at.year == 2020 and rev.received_at > rev.created_at
        needs = db.scalars(select(NeedSnapshot).where(NeedSnapshot.revision_id == rev.id)).all()
        assert {(n.category, n.confirmation) for n in needs} == {(c, "reporter_confirmed") for c in first["payload"]["categories"]}


@pytest.mark.parametrize("mutation", ["latitude", "unconfirmed", "people", "category", "duplicate", "timestamp", "household"])
def test_invalid_input_has_no_partial_writes(sos_setup, mutation):
    body = envelope(sos_setup["household_a"])
    p = body["payload"]
    if mutation == "latitude": p["location"]["latitude"] = 91
    elif mutation == "unconfirmed": p["location"]["confirmed"] = False
    elif mutation == "people": p["people_count"] = 0
    elif mutation == "category": p["categories"] = ["unknown"]
    elif mutation == "duplicate": p["categories"] = ["other", "other"]
    elif mutation == "timestamp": body["created_at"] = "2020-01-01T00:00:00"
    else: p["household_label"] = "x" * 101
    before = counts(sos_setup["engine"])
    with client_for(sos_setup, "reporter-a") as client:
        result = post(client, body)
        assert result.status_code == 422 and "case_id" not in result.text
        field = {"latitude": "payload.location.latitude", "unconfirmed": "payload.location.confirmed",
                 "people": "payload.people_count", "category": "payload.categories", "duplicate": "payload.categories",
                 "timestamp": "created_at", "household": "payload.household_label"}[mutation]
        assert field in result.json()["error"]["message"]
        assert body["payload"]["description"] not in result.text
    assert counts(sos_setup["engine"]) == before


@pytest.mark.parametrize("synthetic", [False, True])
def test_commit_failure_rolls_back_without_receipt(sos_setup, monkeypatch, synthetic):
    from reach_api.http import sos

    class FailingCommitSession(Session):
        pass

    @event.listens_for(FailingCommitSession, 'before_commit')
    def fail_commit(_db):
        raise OperationalError(None, None, RuntimeError('synthetic commit failure'))

    before = counts(sos_setup['engine'])
    body = structured_envelope() if synthetic else envelope(sos_setup['household_a'])
    channel = SYNTHETIC if synthetic else MESSAGES
    with client_for(sos_setup, 'coord-a' if synthetic else 'reporter-a', synthetic=synthetic) as client:
        with monkeypatch.context() as patch:
            patch.setattr(sos, 'Session', FailingCommitSession)
            result = post(client, body, channel)
        assert result.status_code == 503
        assert 'case_id' not in result.text and 'synthetic commit failure' not in result.text
        assert counts(sos_setup['engine']) == before
        assert client.get(f'{MESSAGES}/{body["message_id"]}/receipt').status_code == 404
        assert accepted(post(client, body, channel))['message_id'] == body['message_id']


def test_scope_and_roles_deny_unauthorized_reads_and_writes(sos_setup):
    setup = sos_setup
    body = envelope(setup["household_a"])
    with client_for(setup, "reporter-a") as client:
        receipt = accepted(post(client, body))
    for name in ("reporter-b", "caregiver", "volunteer", "sos-admin"):
        before = counts(setup["engine"])
        with client_for(setup, name) as client:
            assert post(client, envelope(setup["household_a"])).status_code in (403, 404)
            assert client.get(f'{MESSAGES}/{body["message_id"]}/receipt').status_code in (403, 404)
            assert client.get(f'{CASES}/{receipt["case_id"]}').status_code in (403, 404)
        assert counts(setup["engine"]) == before
    with client_for(setup) as client:
        assert post(client, body).status_code == 401


def test_correction_conflicts_preserve_receipt_and_history(sos_setup):
    setup = sos_setup
    initial = envelope(setup["household_a"])
    correction = deepcopy(initial)
    correction.update(message_id=str(uuid4()), report_version=2, expected_case_version=1)
    correction["payload"]["description"] = "Corrected synthetic description"
    correction["payload"]["categories"] = ["evacuation"]
    with client_for(setup, "reporter-a") as client:
        original = accepted(post(client, initial))
        current = accepted(post(client, correction))
        assert current["case_id"] == original["case_id"] and current["case_version"] == 2
        with client_for(setup, "coord-a") as reviewer:
            detail = reviewer.get(f'{CASES}/{current["case_id"]}').json()
            assert detail["original"]["payload"]["categories"] == ["evacuation", "medical_assistance"]
            assert detail["current"]["payload"]["categories"] == ["evacuation"]
        assert post(client, initial).json() == original
        reused = deepcopy(initial)
        reused["payload"]["description"] = "different content"
        assert post(client, reused).status_code == 409
        stale = deepcopy(correction)
        stale["message_id"] = str(uuid4())
        assert post(client, stale).status_code == 409
        without_expected_version = {**correction, "message_id": str(uuid4()), "report_version": 3}
        without_expected_version.pop("expected_case_version")
        assert post(client, without_expected_version).status_code == 409
    with Session(setup["engine"]) as db:
        revisions = db.scalars(select(SourceReportRevision).where(SourceReportRevision.report_id == UUID(initial["report_id"])).order_by(SourceReportRevision.report_version)).all()
        assert [r.distress_description for r in revisions] == [initial["payload"]["description"], correction["payload"]["description"]]
        incident = db.get(Incident, UUID(original["case_id"]))
        assert incident is not None and incident.case_version == 2
        events = db.scalars(select(CaseEvent).where(CaseEvent.incident_id == UUID(original["case_id"]))).all()
        assert {e.event_type for e in events} >= {"report_received", "report_corrected", "conflict"}
        assert all(e.reason for e in events if e.event_type == "conflict")
        assert all(e.conflict_evidence is None for e in events)


def test_concurrent_retries_and_competing_corrections(sos_setup):
    setup = sos_setup
    initial = envelope(setup["household_a"])
    def send(body):
        with client_for(setup, "reporter-a") as client:
            response = post(client, body)
            return response.status_code, response.json()
    with ThreadPoolExecutor(max_workers=2) as pool:
        results = list(pool.map(send, [initial, initial]))
    assert sorted(r[0] for r in results) == [200, 201]
    assert results[0][1] == results[1][1]
    edits = []
    for description in ("First correction", "Second correction"):
        edit = deepcopy(initial)
        edit.update(message_id=str(uuid4()), report_version=2, expected_case_version=1)
        edit["payload"]["description"] = description
        edits.append(edit)
    with ThreadPoolExecutor(max_workers=2) as pool:
        results = list(pool.map(send, edits))
    assert sorted(r[0] for r in results) == [201, 409]
    with Session(setup["engine"]) as db:
        revisions = db.scalars(select(SourceReportRevision).where(SourceReportRevision.report_id == UUID(initial["report_id"]))).all()
        assert len(revisions) == 2
        assert {r.distress_description for r in revisions} & {e["payload"]["description"] for e in edits}


def test_synthetic_guard_and_provenance(sos_setup):
    setup = sos_setup
    body = envelope(None)
    before = counts(setup["engine"])
    with client_for(setup, "coord-a") as client:
        assert post(client, body, SYNTHETIC).status_code == 404
    with client_for(setup, synthetic=True) as client:
        assert post(client, body, SYNTHETIC).status_code == 401
    with client_for(setup, "volunteer", synthetic=True) as client:
        assert post(client, body, SYNTHETIC).status_code == 403
    with client_for(setup, "coord-a", synthetic=True) as client:
        assert client.post(SYNTHETIC, json=body, headers={"Origin": "https://evil.example"}).status_code == 403
        assert counts(setup["engine"]) == before
        receipt = accepted(post(client, body, SYNTHETIC))
        assert client.get(f'{MESSAGES}/{body["message_id"]}/receipt').json() == receipt
    with Session(setup["engine"]) as db:
        rev = db.scalar(select(SourceReportRevision).where(SourceReportRevision.report_id == UUID(body["report_id"])))
        assert rev is not None
        assert rev.is_synthetic and rev.channel == "synthetic" and rev.actor_id == setup["ids"]["coord-a"]
        incident = db.get(Incident, UUID(receipt["case_id"]))
        assert incident is not None and incident.scope_id == setup["scope_a"]


def test_case_scope_paging_and_minimized_list(sos_setup):
    setup = sos_setup
    receipts = []
    for name, household in (("reporter-a", "household_a"), ("reporter-a", "household_a"), ("reporter-b", "household_b")):
        with client_for(setup, name) as client:
            receipts.append(accepted(post(client, envelope(setup[household]))))
    with client_for(setup, "coord-a") as client:
        ids = []
        for page in (1, 2):
            response = client.get(CASES, params={"page": page, "page_size": 1})
            assert response.status_code == 200, response.text
            data = response.json()
            assert data["total"] == 2 and len(data["items"]) == 1
            row = data["items"][0]
            assert not {"contact", "latitude", "longitude"} & row.keys()
            ids.append(row["id"])
        assert set(ids) == {r["case_id"] for r in receipts[:2]}
        assert client.get(f'{CASES}/{receipts[2]["case_id"]}').status_code == 404
        detail = client.get(f'{CASES}/{receipts[0]["case_id"]}')
        assert detail.status_code == 200, detail.text
        data = detail.json()
        assert data["delivery_status"] == "received"
        assert data["team_acceptance_status"] == "not_assigned"
        assert data["rescue_progress"] == "not_started"
        assert data['original']['payload']['description'] == 'Synthetic flood assistance'
        assert data['current']['payload']['categories'] == ['evacuation', 'medical_assistance']
        assert data['verified_needs'] == []
        assert data['history'][0]['kind'] == 'report_received'
        match = client.get(CASES, params={'search': receipts[0]['report_id'], 'category': 'evacuation', 'status': 'received'})
        assert match.status_code == 200 and match.json()['total'] == 1
        assert client.get(CASES, params={'search': receipts[2]['report_id']}).json()['total'] == 0


def test_strict_v2_validation_and_redaction(sos_setup):
    before = counts(sos_setup["engine"])
    with client_for(sos_setup, "coord-a", synthetic=True) as client:
        for path, value in [
            ("schema_version", "2"), ("schema_version", 2.0), ("schema_version", True),
            ("created_at", "2020-01-01T00:00:00"), ("created_at", "1700000000"),
            ("created_at", "0001-01-01T00:00:00+01:00"),
            ("payload.location.latitude", -91), ("payload.location.longitude", "0"),
            ("payload.location.confirmed", False), ("payload.metadata.accuracy_m", "1"),
            ("payload.metadata.accuracy_m", -1), ("payload.metadata.accuracy_m", True),
            ("payload.metadata.relationship", None), ("payload.metadata.relationship", " "),
            ("payload.metadata.reporter_type", "private-protected-term"),
            ("payload.metadata.source", " "), ("payload.metadata.emergency_type", None),
            ("payload.metadata.shelter", True), ("payload.people_count", 0),
            ("payload.people_count", True), ("payload.people_count", 1001),
            ("payload.categories", ["medical_assistance", "medical_assistance"]),
            ("payload.categories", ["private-protected-term"]),
            ("payload.metadata.private-attribute", "private-protected-term"),
            ("actor_id", str(uuid4())), ("correction_reason", "private-protected-term"),
        ]:
            body = structured_envelope()
            *parents, key = path.split(".")
            target = body
            for parent in parents:
                target = target[parent]
            target[key] = value
            response = post(client, body, SYNTHETIC)
            assert response.status_code == 422, (path, response.text)
            message = response.json()["error"]["message"]
            if key not in {"actor_id", "private-attribute"}:
                assert path in message
            assert all(secret not in message for secret in ("private-protected-term", "private-attribute", "actor_id"))
        infinite = dumps(structured_envelope()).replace('"accuracy_m": 0', '"accuracy_m": 1e400')
        response = client.post(SYNTHETIC, content=infinite, headers={**HEADERS, "Content-Type": "application/json"})
        assert response.status_code == 422 and "payload.metadata.accuracy_m" in response.json()["error"]["message"]
        for reason in (None, " ", "r" * 101):
            correction = structured_envelope()
            correction.update(report_version=2, expected_case_version=1, correction_reason=reason)
            response = post(client, correction, SYNTHETIC)
            assert response.status_code == 422 and "correction_reason" in response.json()["error"]["message"]
    with client_for(sos_setup, "reporter-a") as client:
        assert post(client, structured_envelope()).status_code == 422
    assert counts(sos_setup["engine"]) == before


def test_v2_live_eligibility_and_scope(sos_setup):
    setup = sos_setup
    body = structured_envelope()
    before = counts(setup["engine"])
    with client_for(setup, "coord-a") as disabled:
        assert disabled.get(CASES).json()["can_create"] is False
        assert post(disabled, body, SYNTHETIC).status_code == 404
    with client_for(setup, "coord-a", synthetic=True) as client:
        assert client.get(CASES).json()["can_create"] is True
        assert client.post(SYNTHETIC, json=body).status_code == 403
        with Session(setup["engine"]) as db, db.begin():
            db.add(CoordinatorScope(scope_id=setup["scope_b"], user_id=setup["ids"]["coord-a"]))
        assert client.get(CASES).json()["can_create"] is False
        assert post(client, body, SYNTHETIC).status_code == 404
        with Session(setup["engine"]) as db, db.begin():
            for scope in (setup["scope_a"], setup["scope_b"]):
                db.delete(db.get(CoordinatorScope, (scope, setup["ids"]["coord-a"])))
        empty = client.get(CASES).json()
        assert empty["can_create"] is False and empty["total"] == empty["newly_received"] == 0
        assert post(client, body, SYNTHETIC).status_code == 404
        assert client.post("/api/v1/auth/logout", headers=HEADERS).status_code == 204
    with client_for(setup, "coord-a", synthetic=True) as stale:
        assert post(stale, body, SYNTHETIC).status_code == 401
        assert post(stale, {}, SEARCH).status_code == 401
    assert counts(setup["engine"]) == before


def test_v2_correction_requires_expected_version_before_recording_history(sos_setup):
    setup = sos_setup
    initial = structured_envelope()
    with client_for(setup, "coord-a", synthetic=True) as client:
        original = accepted(post(client, initial, SYNTHETIC))
        case_url = f'{CASES}/{original["case_id"]}'
        before = client.get(case_url).json()["history"]
        row_counts = counts(setup["engine"])

        correction = {**initial, "message_id": str(uuid4()), "report_version": 2, "correction_reason": "New details"}
        correction.pop("expected_case_version")
        for payload in (correction, {**correction, "expected_case_version": None}):
            response = post(client, payload, SYNTHETIC)
            assert response.status_code == 422
            assert response.json()["error"]["message"] == "Check the SOS request. Invalid fields: expected_case_version."
        assert client.get(case_url).json()["history"] == before
        assert counts(setup["engine"]) == row_counts

        stale = post(client, {**correction, "expected_case_version": 2}, SYNTHETIC)
        assert stale.status_code == 409
        detail = client.get(case_url).json()
        assert detail["case_version"] == 1
        assert [event["kind"] for event in detail["history"]] == ["report_received", "conflict"]
        valid = {**correction, "message_id": str(uuid4()), "expected_case_version": 1}
        assert accepted(post(client, valid, SYNTHETIC))["case_version"] == 2


def test_v2_receipt_remains_utc_on_replay_in_a_non_utc_database_session(sos_setup):
    url = sos_setup["engine"].url
    options = url.query["options"] + " -cTimeZone=Pacific/Honolulu"
    local_url = url.update_query_dict({"options": options})
    setup = {**sos_setup, "url": SecretStr(local_url.render_as_string(hide_password=False))}
    body = structured_envelope()
    with client_for(setup, "coord-a", synthetic=True) as client:
        original = accepted(post(client, body, SYNTHETIC))
        assert datetime.fromisoformat(original["received_at"]).utcoffset() == timedelta(0)
    with client_for(setup, "coord-a", synthetic=True) as restarted:
        response = post(restarted, body, SYNTHETIC)
        assert response.status_code == 200 and response.json() == original
        lookup = restarted.get(f'{MESSAGES}/{body["message_id"]}/receipt')
        assert lookup.status_code == 200 and lookup.json() == original


def test_synthetic_conflict_evidence_is_durable_minimal_and_owner_only(sos_setup, caplog):
    setup = sos_setup
    initial = structured_envelope()
    rejected = deepcopy(initial)
    rejected.update(message_id=str(uuid4()), report_version=2, expected_case_version=2,
                    correction_reason="rejected private reason")
    rejected["payload"].update(description="rejected private description", contact="rejected private contact",
                               household_label="rejected private household", people_count=19,
                               categories=["other", "evacuation"])
    rejected["payload"]["metadata"].update(reporter_name="rejected private name", address="rejected private address",
                                           support_notes="rejected private support")
    rejected["payload"]["location"].update(latitude=18.023, longitude=45.067, label="rejected private location")
    evidence = {
        "message_id": rejected["message_id"], "expected_case_version": 2,
        "people_count": 19, "categories": ["evacuation", "other"],
    }
    with caplog.at_level("INFO", logger="reach.http"):
        with client_for(setup, "coord-a", synthetic=True) as owner:
            receipt = accepted(post(owner, initial, SYNTHETIC))
            case_url = f'{CASES}/{receipt["case_id"]}'
            before = owner.get(case_url).json()
            row_counts = counts(setup["engine"])
            response = post(owner, rejected, SYNTHETIC)
            assert response.status_code == 409 and response.headers["cache-control"] == "no-store"
            assert "rejected private" not in response.text

        with client_for(setup, "coord-a", synthetic=True) as restarted:
            assert post(restarted, rejected, SYNTHETIC).status_code == 409
            changed_retry = deepcopy(rejected)
            changed_retry["payload"]["people_count"] = 20
            assert post(restarted, changed_retry, SYNTHETIC).status_code == 409
            changed_retry["expected_case_version"] = receipt["case_version"]
            assert post(restarted, changed_retry, SYNTHETIC).status_code == 409
            reused = structured_envelope()
            reused["message_id"] = rejected["message_id"]
            assert post(restarted, reused, SYNTHETIC).status_code == 409
            accepted_replay = post(restarted, initial, SYNTHETIC)
            assert accepted_replay.status_code == 200 and accepted_replay.json() == receipt
            rejected_receipt = restarted.get(f'{MESSAGES}/{rejected["message_id"]}/receipt')
            assert rejected_receipt.status_code == 404
            detail_response = restarted.get(case_url)
            assert detail_response.status_code == 200 and detail_response.headers["cache-control"] == "no-store"
            detail = detail_response.json()
            assert detail["can_correct"] is True
            assert detail["original"] == before["original"] and detail["current"] == before["current"]
            assert detail["history"][:-1] == before["history"]
            conflict = detail["history"][-1]
            assert conflict["kind"] == "conflict" and conflict["reason"] == "version_or_identity_conflict"
            assert conflict["conflict_evidence"] == evidence
            assert conflict["actor_id"] == str(setup["ids"]["coord-a"])
            assert (conflict["report_version"], conflict["case_version"], detail["case_version"]) == (2, 1, 1)
            assert datetime.fromisoformat(conflict["occurred_at"]) >= datetime.fromisoformat(receipt["received_at"])
            assert "rejected private" not in detail_response.text
            listing = restarted.get(CASES)
            search = post(restarted, {"category": "other"}, SEARCH)
            for directory in (listing, search):
                assert directory.status_code == 200
                assert "conflict_evidence" not in directory.text and rejected["message_id"] not in directory.text
            assert search.json()["total"] == 0
    assert "rejected private" not in caplog.text
    assert counts(setup["engine"]) == (*row_counts[:-1], row_counts[-1] + 1)

    with Session(setup["engine"]) as db:
        stored = db.get(CaseEvent, UUID(conflict["id"]))
        assert stored.conflict_evidence == evidence

    with client_for(setup, "coord-a") as disabled:
        detail = disabled.get(case_url).json()
        assert detail["can_correct"] is False
        assert detail["history"][-1] == {**conflict, "conflict_evidence": None}

    with client_for(setup, "coord-b", synthetic=True) as reader:
        assert reader.get(case_url).status_code == 404
        assert post(reader, rejected, SYNTHETIC).status_code == 404
        with Session(setup["engine"]) as db, db.begin():
            db.add(CoordinatorScope(scope_id=setup["scope_a"], user_id=setup["ids"]["coord-b"]))
        detail = reader.get(case_url).json()
        assert detail["can_correct"] is False
        assert detail["history"][-1] == {**conflict, "conflict_evidence": None}
        assert post(reader, rejected, SYNTHETIC).status_code == 404
    with Session(setup["engine"]) as db, db.begin():
        db.delete(db.get(CoordinatorScope, (setup["scope_a"], setup["ids"]["coord-a"])))
    with client_for(setup, "coord-a", synthetic=True) as former_owner:
        assert former_owner.get(case_url).status_code == 404
        assert post(former_owner, rejected, SYNTHETIC).status_code == 404
    assert counts(setup["engine"]) == (*row_counts[:-1], row_counts[-1] + 1)


def test_changed_message_for_another_report_does_not_attach_conflict_evidence(sos_setup):
    setup = sos_setup
    first, second = envelope(None), envelope(None)
    with client_for(setup, "coord-a", synthetic=True) as owner:
        earlier = accepted(post(owner, first, SYNTHETIC))
        later = accepted(post(owner, second, SYNTHETIC))
        changed = {**second, "message_id": first["message_id"], "report_version": 2, "expected_case_version": 1}
        for _ in range(2):
            assert post(owner, changed, SYNTHETIC).status_code == 409
        earlier_history = owner.get(f'{CASES}/{earlier["case_id"]}').json()["history"]
        later_history = owner.get(f'{CASES}/{later["case_id"]}').json()["history"]
        assert [event["kind"] for event in earlier_history] == ["report_received", "conflict"]
        assert [event["kind"] for event in later_history] == ["report_received"]
        assert earlier_history[-1]["conflict_evidence"] is None
        assert post(owner, first, SYNTHETIC).json() == earlier
        assert post(owner, second, SYNTHETIC).json() == later

        # A same-report v1 conflict may omit the expected case version.
        same_report = {**second, "message_id": str(uuid4()), "report_version": 2}
        assert post(owner, same_report, SYNTHETIC).status_code == 409
        history = owner.get(f'{CASES}/{later["case_id"]}').json()["history"]
        assert history[-1]["conflict_evidence"] == {
            "message_id": same_report["message_id"], "expected_case_version": None,
            "people_count": 2, "categories": ["evacuation", "medical_assistance"],
        }
    with Session(setup["engine"]) as db:
        assert db.get(CaseEvent, UUID(earlier_history[-1]["id"])).conflict_evidence is None


def test_v2_concurrent_replay_and_reasoned_correction(sos_setup):
    setup = sos_setup
    initial = structured_envelope()

    def send(body):
        with client_for(setup, "coord-a", synthetic=True) as client:
            response = post(client, body, SYNTHETIC)
            return response.status_code, response.json()

    with ThreadPoolExecutor(max_workers=2) as pool:
        results = list(pool.map(send, [initial, initial]))
    assert sorted(code for code, _ in results) == [200, 201]
    original = results[0][1]
    assert original == results[1][1]
    case_url = f'{CASES}/{original["case_id"]}'

    assert send(initial) == (200, original)
    changed = deepcopy(initial)
    changed["payload"]["metadata"]["shelter"] = "yes"
    assert send(changed)[0] == 409
    corrections = []
    for reason in ("Updated report", "Alternate report"):
        correction = deepcopy(initial)
        correction.update(message_id=str(uuid4()), expected_case_version=1, report_version=2,
                          correction_reason=f" {reason} ")
        correction["payload"]["metadata"]["source"] = reason
        corrections.append(correction)
    with ThreadPoolExecutor(max_workers=2) as pool:
        results = list(pool.map(send, corrections))
    assert sorted(code for code, _ in results) == [201, 409]
    edit, receipt = next((edit, result) for edit, (code, result) in zip(corrections, results) if code == 201)
    assert send(edit) == (200, receipt)
    changed = {**edit, "correction_reason": "Different reason"}
    assert send(changed)[0] == 409
    assert send(initial) == (200, original)

    with client_for(setup, "coord-a", synthetic=True) as client:
        detail = client.get(case_url).json()
        assert detail["can_correct"] is True
        first_at, last_at, observed_at = (datetime.fromisoformat(detail[key]) for key in
                                          ("first_received_at", "received_at", "observed_at"))
        assert first_at == datetime.fromisoformat(original["received_at"]) < last_at
        assert last_at == datetime.fromisoformat(receipt["received_at"]) <= observed_at
        assert detail["original"]["payload"]["metadata"] == initial["payload"]["metadata"]
        assert detail["current"]["payload"]["metadata"] == edit["payload"]["metadata"]
        assert detail["current"]["actor_id"] == str(setup["ids"]["coord-a"])
        assert detail["current"]["channel"] == "synthetic"
        history_keys = [(datetime.fromisoformat(event["occurred_at"]), event["id"]) for event in detail["history"]]
        assert history_keys == sorted(history_keys)
        accepted_events = [event for event in detail["history"] if event["kind"] == "report_corrected"]
        assert len(accepted_events) == 1 and accepted_events[0]["reason"] == edit["correction_reason"].strip()
        assert detail["delivery_status"] == "received" and detail["team_acceptance_status"] == "not_assigned"
        assert detail["rescue_progress"] == "not_started" and detail["verified_needs"] == []
        directory = client.get(CASES).json()
        assert directory["total"] == 1
        row = directory["items"][0]
        assert row["location_label"] == "Test Bay" and row["emergency_type"] == "Flood" and row["people_count"] == 2
        assert not {"contact", "metadata", "payload", "household_label", "reporter_name"} & row.keys()
        legacy_edit = envelope(None)
        legacy_edit.update(report_id=initial["report_id"], expected_case_version=2, report_version=3)
        assert post(client, legacy_edit, SYNTHETIC).status_code == 409
    with client_for(setup, "coord-a") as disabled:
        assert disabled.get(case_url).json()["can_correct"] is False
        assert post(disabled, edit, SYNTHETIC).status_code == 404

    with client_for(setup, "coord-b", synthetic=True) as reader:
        out_of_scope = reader.get(case_url).json()["error"]
        absent = reader.get(f"{CASES}/{uuid4()}").json()["error"]
        assert {k: out_of_scope[k] for k in ("code", "message")} == {k: absent[k] for k in ("code", "message")}
        assert post(reader, edit, SYNTHETIC).status_code == 404
        with Session(setup["engine"]) as db, db.begin():
            db.add(CoordinatorScope(scope_id=setup["scope_a"], user_id=setup["ids"]["coord-b"]))
        assert reader.get(case_url).json()["can_correct"] is False
        assert post(reader, edit, SYNTHETIC).status_code == 404
    with client_for(setup, "sos-admin", synthetic=True) as admin:
        assert admin.get(case_url).status_code == 403
        assert post(admin, {}, SEARCH).status_code == 403
    with Session(setup["engine"]) as db, db.begin():
        db.delete(db.get(CoordinatorScope, (setup["scope_a"], setup["ids"]["coord-a"])))
    assert send(initial)[0] == 404
    assert send(edit)[0] == 404


def test_scoped_search_and_counts_by_original_utc_receipt(sos_setup, caplog):
    setup = sos_setup
    with client_for(setup, "coord-a", synthetic=True) as coord, client_for(setup, "coord-b", synthetic=True) as other:
        first = structured_envelope()
        reports = [accepted(post(coord, body, SYNTHETIC)) for body in (first, structured_envelope(), structured_envelope())]
        outside = accepted(post(other, structured_envelope(), SYNTHETIC))
        current = deepcopy(first)
        current.update(message_id=str(uuid4()), expected_case_version=1, report_version=2, correction_reason="New revision")
        accepted(post(coord, current, SYNTHETIC))
        now = datetime.now(UTC)
        midnight = now.replace(hour=0, minute=0, second=0, microsecond=0)
        day = midnight.date().isoformat()
        tomorrow = (midnight + timedelta(days=1)).date().isoformat()
        with Session(setup["engine"]) as db, db.begin():
            for receipt, timestamp in zip(reports, (midnight - timedelta(microseconds=1), midnight, midnight)):
                revision = db.scalar(select(SourceReportRevision).where(
                    SourceReportRevision.report_id == UUID(receipt["report_id"]), SourceReportRevision.report_version == 1))
                revision.received_at = timestamp

        with caplog.at_level("INFO", logger="reach.http"):
            search = {
                "search": "Marker 25%_a", "location": "18 Test Road", "category": "evacuation",
                "delivery": "received", "team": "not_assigned", "rescue": "not_started",
                "sort": "first_received_at", "direction": "asc", "page_size": 1,
            }
            result = post(coord, search, SEARCH)
            assert result.status_code == 200, result.text
            assert result.headers["cache-control"] == "no-store"
            data = result.json()
            assert data["total"] == 3 and data["newly_received"] == 2
            assert datetime.fromisoformat(data["period_start"]) == midnight
            assert datetime.fromisoformat(data["period_end"]) == midnight + timedelta(days=1)
            assert data["items"][0]["id"] == reports[0]["case_id"]
            assert data["awaiting_verification"] == 3
            assert all(data[key] is None for key in ("overdue", "active", "resolved"))
            seeing = []
            for page in (1, 2, 3):
                filtered = post(coord, {**search, "from_date": day, "to_date": tomorrow, "page": page}, SEARCH).json()
                assert filtered["total"] == filtered["newly_received"] == 2
                seeing.extend(row["id"] for row in filtered["items"])
            assert seeing == sorted(r["case_id"] for r in reports[1:])
            assert post(coord, {**search, "to_date": day}, SEARCH).json()["total"] == 1
            assert post(coord, {**search, "team": "unavailable"}, SEARCH).json()["total"] == 0
            assert post(coord, {"search": first["report_id"][:12].upper()}, SEARCH).json()["total"] == 1
            assert post(coord, {"search": outside["case_id"]}, SEARCH).json()["total"] == 0
            assert post(coord, {"search": "synthetic contact"}, SEARCH).json()["total"] == 0
            assert post(coord, {"location": "Marker 2500a"}, SEARCH).json()["total"] == 0
            legacy = coord.get(CASES, params={"status": "not_started", "from_date": day, "to_date": tomorrow})
            assert legacy.status_code == 200, legacy.text
            assert legacy.json()["total"] == 2
            for invalid in ({"sort": "contact"}, {"direction": "descending"}, {"page_size": 101}, {"page": True},
                            {"from_date": "2025-02-29"}, {"from_date": day, "to_date": day},
                            {"contact": "private-protected-term"}):
                error = post(coord, invalid, SEARCH)
                assert error.status_code == 422 and error.headers["cache-control"] == "no-store"
                assert "private-protected-term" not in error.text
            assert coord.post(SEARCH, json=search, headers={"Origin": "https://evil.example"}).status_code == 403
            assert coord.post(SEARCH, json=search).status_code == 403
        assert all(term not in caplog.text for term in ("Marker 25%_a", "18 Test Road", "private-protected-term"))


def test_legacy_receipt_and_replay_survive_metadata_upgrade(sos_setup):
    setup = sos_setup
    body = envelope(setup["household_a"])
    with client_for(setup, "reporter-a") as client:
        receipt = accepted(post(client, body))
    with setup["engine"].begin() as connection:
        config = Config(str(Path(__file__).resolve().parents[1] / "alembic.ini"))
        config.attributes["connection"] = connection
        command.downgrade(config, "0003_sos_cases")
        command.upgrade(config, "head")
    with client_for(setup, "reporter-a") as client:
        replay = post(client, body)
        assert replay.status_code == 200 and replay.json() == receipt
        assert client.get(f'{MESSAGES}/{body["message_id"]}/receipt').json() == receipt
    with client_for(setup, "coord-a", synthetic=True) as coord:
        detail = coord.get(f'{CASES}/{receipt["case_id"]}').json()
        assert detail["original"]["payload"]["metadata"] is None
        assert detail["current"]["payload"]["metadata"] is None
        assert detail["first_received_at"] == detail["received_at"]
        assert datetime.fromisoformat(detail["received_at"]) == datetime.fromisoformat(receipt["received_at"])
        assert detail["can_correct"] is False
