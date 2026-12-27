"""PostgreSQL integration tests for SOS intake and scoped case reads.

Requires REACH_TEST_DATABASE_URL; conftest creates an isolated migrated schema.
"""
from concurrent.futures import ThreadPoolExecutor
from copy import deepcopy
from uuid import UUID, uuid4

import pytest
from fastapi.testclient import TestClient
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


def counts(engine):
    with Session(engine) as db:
        return tuple(db.scalar(select(func.count()).select_from(model)) for model in
                     (Incident, SourceReport, SourceReportRevision, IntakeMessage, NeedSnapshot, CaseEvent))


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


def test_commit_failure_rolls_back_without_receipt(sos_setup, monkeypatch):
    from reach_api.http import sos

    class FailingCommitSession(Session):
        pass

    @event.listens_for(FailingCommitSession, 'before_commit')
    def fail_commit(_db):
        raise OperationalError(None, None, RuntimeError('synthetic commit failure'))

    before = counts(sos_setup['engine'])
    body = envelope(sos_setup['household_a'])
    with client_for(sos_setup, 'reporter-a') as client:
        with monkeypatch.context() as patch:
            patch.setattr(sos, 'Session', FailingCommitSession)
            result = post(client, body)
        assert result.status_code == 503
        assert 'case_id' not in result.text and 'synthetic commit failure' not in result.text
        assert counts(sos_setup['engine']) == before
        assert client.get(f'{MESSAGES}/{body["message_id"]}/receipt').status_code == 404
        assert accepted(post(client, body))['message_id'] == body['message_id']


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
    with client_for(setup, "reporter-a") as client:
        original = accepted(post(client, initial))
        current = accepted(post(client, correction))
        assert current["case_id"] == original["case_id"] and current["case_version"] == 2
        assert post(client, initial).json() == original
        reused = deepcopy(initial)
        reused["payload"]["description"] = "different content"
        assert post(client, reused).status_code == 409
        stale = deepcopy(correction)
        stale["message_id"] = str(uuid4())
        assert post(client, stale).status_code == 409
    with Session(setup["engine"]) as db:
        revisions = db.scalars(select(SourceReportRevision).where(SourceReportRevision.report_id == UUID(initial["report_id"])).order_by(SourceReportRevision.report_version)).all()
        assert [r.distress_description for r in revisions] == [initial["payload"]["description"], correction["payload"]["description"]]
        incident = db.get(Incident, UUID(original["case_id"]))
        assert incident is not None and incident.case_version == 2
        events = db.scalars(select(CaseEvent).where(CaseEvent.incident_id == UUID(original["case_id"]))).all()
        assert {e.event_type for e in events} >= {"report_received", "report_corrected", "conflict"}
        assert all(e.reason for e in events if e.event_type == "conflict")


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
