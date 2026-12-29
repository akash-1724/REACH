"""Cross-check the directory and source details against real coordination writes."""
from datetime import UTC, datetime, timedelta
from uuid import UUID, uuid4

import pytest
from sqlalchemy import select
from sqlalchemy.orm import Session

from reach_api.persistence.models import Incident, SourceReport, SourceReportRevision
from reach_api.followups import evaluate_due

from tests.test_sos_intake import (
    CASES, SEARCH, SYNTHETIC, accepted, client_for, post, sos_setup, structured_envelope,
)

pytestmark = pytest.mark.integration


def test_unreliable_receipt_is_unranked_and_excluded_from_period(sos_setup):
    with client_for(sos_setup, "coord-a", synthetic=True) as client:
        valid, future = [accepted(post(client, structured_envelope(), SYNTHETIC)) for _ in range(2)]
        with Session(sos_setup["engine"]) as db, db.begin():
            source = db.scalar(select(SourceReportRevision).where(
                SourceReportRevision.report_id == UUID(future["report_id"])))
            source.received_at = datetime.now(UTC) + timedelta(days=1)
        listing = post(client, {"sort": "first_received_at", "direction": "desc"}, SEARCH).json()
        assert [item["id"] for item in listing["items"]] == [valid["case_id"], future["case_id"]]
        assert listing["items"][1]["first_received_at"] is None
        assert listing["items"][1]["coordination"]["rank"] is None
        period = post(client, {"from_date": "2020-01-01"}, SEARCH).json()
        assert period["total"] == period["newly_received"] == 1
        # A legacy import may have only a later revision. Never present that
        # revision as the original, or lose the source from the directory.
        legacy, report = uuid4(), uuid4()
        with Session(sos_setup["engine"]) as db, db.begin():
            source = db.get(SourceReport, UUID(valid["report_id"]))
            db.add(Incident(id=legacy, scope_id=sos_setup["scope_a"]))
            db.flush()
            db.add(SourceReport(id=report, incident_id=legacy, household_id=source.household_id,
                                reporter_id=source.reporter_id))
            db.flush()
            now = datetime.now(UTC)
            db.add(SourceReportRevision(report_id=report, report_version=2, actor_id=source.reporter_id,
                                        channel="synthetic", is_synthetic=True, created_at=now,
                                        received_at=now, distress_description="Legacy training case",
                                        latitude=2, longitude=3, people_count=1))
        missing = post(client, {"search": str(legacy)}, SEARCH).json()
        assert missing["total"] == 1 and missing["items"][0]["first_received_at"] is None
        detail = client.get(f"{CASES}/{legacy}").json()
        assert detail["original"] is None and detail["current"]["report_version"] == 2
        assert "missing_service_receipt" in detail["coordination"]["flags"]


def test_group_drills_and_source_history(sos_setup):
    scope = {"scope_id": str(sos_setup["scope_a"])}
    with client_for(sos_setup, "coord-a", synthetic=True) as client:
        def directory(**filters):
            response = post(client, filters, SEARCH)
            assert response.status_code == 200, response.text
            return response.json()

        def decide(kind, **params):
            view = post(client, scope, "/api/v1/verification/search")
            assert view.is_success, view.text
            token = view.json()["version"]
            command = {
                **scope, "action_id": str(uuid4()), "kind": kind, "version": token,
                "reason": "Same synthetic flood and address, separate households", **params,
            }
            if kind == "policy":
                assert post(client, command, "/api/v1/verification/actions").status_code == 409
                assert post(client, command, "/api/v1/priority/preview").status_code == 200
                changed = {**command, "policy": {**params["policy"], "stale_minutes": 15}}
                assert post(client, changed, "/api/v1/verification/actions").status_code == 409
            response = post(client, command, "/api/v1/verification/actions")
            assert response.is_success, response.text
            if kind == "policy":
                assert post(client, command, "/api/v1/verification/actions").json() == response.json()

        a, b = [accepted(post(client, structured_envelope(), SYNTHETIC)) for _ in range(2)]
        before = directory(page_size=1)
        assert post(client, {"overdue": True}, SEARCH).status_code == 409
        assert before["total"] == before["awaiting_verification"] == 2
        pair = {"case_id": a["case_id"], "other_id": b["case_id"]}
        decide("candidate", **pair)
        decide("link", **pair)
        decide("confirm", case_id=a["case_id"])
        linked = directory()
        assert linked["snapshot"] != before["snapshot"]
        assert linked["source_count"] == 2
        assert linked["total"] == linked["awaiting_verification"] == 1
        earliest = client.get(f"{CASES}/{a['case_id']}").json()["first_received_at"]
        assert linked["items"][0]["first_received_at"] == earliest
        assert directory(initial_review=True, verification="confirmed", category="evacuation")["total"] == 1
        member = directory(search=b["report_id"])["items"][0]
        assert member["id"] == b["case_id"] and member["coordination"]["anchor_id"] == a["case_id"]
        assert not {"history", "description", "contact"} & member["coordination"].keys()
        decide("correct", case_id=b["case_id"], needs=[])
        assert directory(initial_review=True)["total"] == directory()["awaiting_verification"] == 0
        decide("policy", policy={"levels": [{"name": "Review", "followup_minutes": 60,
                                              "escalation_minutes": 10}], "stale_minutes": 120})
        decide("urgency", case_id=a["case_id"], urgency="Review")
        evaluate_due(sos_setup["engine"])
        filters = dict(verification="corrected", urgency="Review", overdue=False)
        assert directory(**filters)["total"] == 1
        assert directory(**{**filters, "overdue": True})["total"] == 0
        decide("unlink", **pair)
        assert directory()["total"] == 2
        detail = client.get(f"{CASES}/{b['case_id']}").json()
        assert detail["coordination"]["verified_needs"] == []
        assert detail["current"]["payload"]["categories"]
        assert "correct" in {event["kind"] for event in detail["coordination"]["history"]}
        assert detail["rescue_progress"] == "not_started"
